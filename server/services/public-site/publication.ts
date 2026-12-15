import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { pageKeys, sha256, validateBundle, type Publication } from "@rnav/publication";
import { createPostgresPublicSiteRepository } from "./postgres-repository.js";
import { createPublicSiteService } from "./service.js";
import type { StorageProvider } from "../storage/provider.js";

import { ownedMediaOrigins as allowedOrigins, shouldCopyMedia } from "./media-policy.js";
function mediaType(bytes: Buffer) {
  if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return ["image/png","png"];
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return ["image/jpeg","jpg"];
  if (bytes.toString("ascii",0,4)==="RIFF" && bytes.toString("ascii",8,12)==="WEBP") return ["image/webp","webp"];
  if (bytes.toString("ascii",0,5)==="%PDF-") return ["application/pdf","pdf"];
  throw new Error("Unsupported public media type");
}
async function download(src: string) {
  const url = new URL(src);
  if (!allowedOrigins.has(url.origin) || url.username || url.password || url.hash || url.search) throw new Error("Public media origin is not approved");
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.body) throw new Error("Public media download failed");
  const chunks: Uint8Array[] = []; let size = 0;
  for await (const chunk of response.body) { size += chunk.length; if (size > 20971520) throw new Error("Public media too large"); chunks.push(chunk); }
  return Buffer.concat(chunks);
}

// The same tested PublicSiteService projections used by public APIs are the only export boundary.
export async function preparePublication(pool: Pool, storage: StorageProvider, destination: string) {
  const client = await pool.connect();
  const publication: Publication = { schemaVersion:1, publicationId:randomUUID(), generatedAt:new Date().toISOString(), pages:{}, members:{}, media:[] };
  const objects = new Map<string,{object_key:string;storage_provider:"local"|"cos";checksum_sha256:string;size_bytes:string}>();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const facultyOnly = process.env.RNAV_FACULTY_PAPERS_ONLY === "true";
    const service = createPublicSiteService(createPostgresPublicSiteRepository(client, { facultyOnly }));
    if (facultyOnly) {
      const home = await service.getHome();
      const featured = home.featuredResearchIds?.length ? home.featuredResearchIds :
        home.featuredPublicationId ? [home.featuredPublicationId] : [];
      const { rows } = await client.query<{ id: string }>("SELECT id FROM research_items WHERE faculty_confirmed");
      const confirmed = new Set(rows.map(({ id }) => id));
      if (!confirmed.size) throw new Error("没有已核实的老师论文，已停止生成公开版本");
      if (featured.some((id: string) => !confirmed.has(id))) {
        throw new Error("首页精选包含未核实或缺失的论文，请先更新首页精选");
      }
    }
    const methods = { bootstrap:service.getBootstrap, home:service.getHome, directions:service.getDirections, homepage:service.getHomepage, research:service.getResearch, news:service.getNews, team:service.getTeam, facilities:service.getFacilities, contact:service.getContact };
    for (const key of pageKeys) publication.pages[key] = await methods[key as keyof typeof methods]();
    const slugs = new Set<string>();
    const findSlugs = (value: unknown) => {
      if (Array.isArray(value)) value.forEach(findSlugs);
      else if (value && typeof value === "object") {
        if ("slug" in value && typeof value.slug === "string" && value.slug) slugs.add(value.slug);
        Object.values(value).forEach(findSlugs);
      }
    };
    findSlugs(publication.pages.team);
    for (const slug of slugs) {
      const profile = await service.getTeamMemberProfile(slug);
      if (profile) Object.defineProperty(publication.members,slug,{value:profile,enumerable:true});
    }
    const result = await client.query<{url:string;object_key:string;storage_provider:"local"|"cos";checksum_sha256:string;size_bytes:string}>("SELECT url,object_key,storage_provider,checksum_sha256,size_bytes FROM media_assets WHERE status='active'");
    result.rows.forEach(row => {const previous=objects.get(row.url);if(previous&&previous.checksum_sha256!==row.checksum_sha256)throw new Error("Conflicting media metadata");objects.set(row.url,row);});
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
  // Exclusive destination, never overwrite an already reviewed package.
  await mkdir(destination);
  await mkdir(join(destination,"media"));
  const copied = new Map<string, Promise<string>>();
  const mediaWrites = new Map<string, Promise<void>>();
  async function copyMedia(value: string) {
    const object = objects.get(value);
    let bytes: Buffer;
    if (object?.storage_provider === "local") {
      const provider = storage.forProvider?.("local") ?? storage;
      if (!provider.getObject) throw new Error("Local object reader unavailable");
      bytes = await provider.getObject(object.object_key);
    } else if (object && storage.forProvider?.("cos").getObject) {
      bytes = await storage.forProvider("cos").getObject!(object.object_key);
    } else bytes = await download(value);
    if (!bytes.length || bytes.length > 20971520) throw new Error("Public media size invalid");
    if (object && (sha256(bytes) !== object.checksum_sha256 || bytes.length !== Number(object.size_bytes))) {
      throw new Error("Source media integrity mismatch");
    }
    const [contentType, extension] = mediaType(bytes);
    const hash = sha256(bytes), path = `media/${hash}.${extension}`;
    let write = mediaWrites.get(path);
    if (!write) {
      write = writeFile(join(destination, path), bytes, { flag: "wx", mode: 0o600 }).then(() => {
        publication.media.push({ path, sha256: hash, contentType, size: bytes.length });
      });
      mediaWrites.set(path, write);
    }
    await write;
    return `/published-media/${publication.publicationId}/${hash}.${extension}`;
  }
  const transform = async (value: unknown, field = ""): Promise<unknown> => {
    if (typeof value === "string" && shouldCopyMedia(value,field,objects.has(value))) {
      if (!value) return value;
      // Repo-native immutable brand/placeholder assets ship with the independent web image.
      if (/^\/(?:brand\/|og-default\.svg$)/.test(value)) return value;
      let copy = copied.get(value);
      if (!copy) {
        copy = copyMedia(value);
        copied.set(value, copy);
      }
      return copy;
    }
    if (Array.isArray(value)) return Promise.all(value.map(item=>transform(item)));
    if (value && typeof value === "object") {
      const result: Record<string,unknown> = Object.create(null);
      for (const [key,item] of Object.entries(value)) result[key] = await transform(item,key);
      return result;
    }
    return value;
  };
  publication.pages = await transform(publication.pages) as Record<string,unknown>;
  publication.members = await transform(publication.members) as Record<string,unknown>;
  publication.media.sort((a, b) => a.path.localeCompare(b.path));
  const bytes = JSON.stringify(publication,null,2)+"\n";
  await writeFile(join(destination,"snapshot.json"),bytes,{flag:"wx",mode:0o600});
  await validateBundle(destination);
  return {publicationId:publication.publicationId,sha256:sha256(bytes),pages:pageKeys.length,members:Object.keys(publication.members).length,media:publication.media.length};
}
