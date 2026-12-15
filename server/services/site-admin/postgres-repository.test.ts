import assert from "node:assert/strict";
import test from "node:test";
import { AssetReferenceError, RevisionConflictError, createPostgresSiteAdminRepository } from "./postgres-repository.js";
import { collectionRequestSchemas } from "./schemas.js";

type Call = { sql: string; values?: readonly unknown[] };

class FakeClient {
  calls: Call[] = [];
  released = false;
  failOn = "";
  async query(sql: string, values?: readonly unknown[]) {
    this.calls.push({ sql, values });
    if (this.failOn && sql.includes(this.failOn)) throw new Error("insert failed");
    if (sql.includes("UPDATE site_content_revisions")) {
      return values?.[1] === "7" ? { rowCount: 1, rows: [{ revision: "8" }] } : { rowCount: 0, rows: [] };
    }
    if (sql.includes("RETURNING id::text AS id")) return { rowCount: 1, rows: [{ id: "101" }] };
    return { rowCount: 1, rows: [] };
  }
  release() { this.released = true; }
}

test("snapshot uses one repeatable-read read-only transaction for every query", async () => {
  const client = new FakeClient();
  const poolQueries: string[] = [];
  const pool = {
    connect: async () => client,
    query: async (sql: string) => {
      poolQueries.push(sql);
      return { rowCount: 0, rows: [] };
    }
  };
  const repository = createPostgresSiteAdminRepository(pool as never);

  await repository.getSnapshot();

  assert.deepEqual(poolQueries, []);
  assert.equal(client.calls[0]?.sql, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  assert.equal(client.calls.some(({ sql }) => sql.includes("FROM page_content")), true);
  assert.equal(client.calls.some(({ sql }) => sql.includes("FROM site_content_revisions")), true);
  assert.equal(client.calls.some(({ sql }) => sql.includes("FROM research_items")), false);
  assert.equal(client.calls.some(({ sql }) => sql.includes("FROM contact_extra_cards")), true);
  assert.equal(client.calls.at(-1)?.sql, "COMMIT");
  assert.equal(client.released, true);
});

test("snapshot rolls back before releasing when a read fails", async () => {
  const client = new FakeClient();
  client.failOn = "FROM news_items";
  const repository = createPostgresSiteAdminRepository({ connect: async () => client } as never);

  await assert.rejects(repository.getSnapshot(), /insert failed/);

  assert.equal(client.calls.at(-1)?.sql, "ROLLBACK");
  assert.equal(client.released, true);
});

test("page update returns a conflict before changing content", async () => {
  const client = new FakeClient();
  const repository = createPostgresSiteAdminRepository({ connect: async () => client } as never);
  await assert.rejects(
    repository.replacePage("home", { hero: {} }, "6", "user-1"),
    RevisionConflictError
  );
  assert.equal(client.calls.some(({ sql }) => sql.includes("INSERT INTO page_content")), false);
  assert.equal(client.calls.at(-1)?.sql, "ROLLBACK");
});

test("snapshot-style media parse and reach repository mapping without loss", async () => {
  const assetIds = {
    newsImage: "33333333-3333-4333-8333-333333333333",
    teamImage: "44444444-4444-4444-8444-444444444444",
    facilityImage: "55555555-5555-4555-8555-555555555555"
  };
  const cases = [
    {
      schema: collectionRequestSchemas.news,
      method: "replaceNewsItems",
      items: [
        { id: "asset-news", image: { assetId: assetIds.newsImage, src: null } },
        { id: "src-news", image: { assetId: null, src: "/news.jpg" } },
        { id: "no-media-news", image: null }
      ],
      assetId: assetIds.newsImage,
      src: "/news.jpg",
      inserts: ["INSERT INTO news_items"]
    },
    {
      schema: collectionRequestSchemas.facility,
      method: "replaceFacilityItems",
      items: [
        { id: "1", category: "quadrupeds", image: { assetId: assetIds.facilityImage, src: null } },
        { id: "2", category: "quadrupeds", image: { assetId: null, src: "/facility.jpg" } },
        { id: "3", category: "quadrupeds", image: null }
      ],
      assetId: assetIds.facilityImage,
      src: "/facility.jpg",
      inserts: ["INSERT INTO facility_items"]
    }
  ] as const;

  for (const contract of cases) {
    const parsed = contract.schema.parse({ expectedUpdatedAt: "7", items: contract.items });
    assert.deepEqual(parsed.items, contract.items, contract.method);

    const client = new FakeClient();
    const repository = createPostgresSiteAdminRepository({ connect: async () => client } as never);
    await (repository[contract.method] as (items: any[], expected: string, actor: string) => Promise<string>)(parsed.items, "7", "user-1");

    const inserts = client.calls.filter(({ sql }) => contract.inserts.some((fragment) => sql.includes(fragment)));
    assert.equal(inserts.length, 3, contract.method);
    assert.ok(inserts[0]?.values && inserts[1]?.values && inserts[2]?.values, contract.method);
    assert.equal(inserts[0].values?.includes(contract.assetId), true, contract.method);
    assert.equal(inserts[0].values?.filter((value) => value === null).length >= 1, true, contract.method);
    assert.equal(inserts[1].values?.includes(contract.src), true, contract.method);
    assert.equal(inserts[2].values?.filter((value) => value === null).length >= 2, true, contract.method);
  }
});

test("news replacements persist categories and link variants", async () => {
  const newsClient = new FakeClient();
  const newsRepository = createPostgresSiteAdminRepository({ connect: async () => newsClient } as never);
  await newsRepository.replaceNewsItems([{
    id: "news-1",
    category: { zh: "学术动态", en: "Research" },
    link: { label: { en: "Details" }, href: "/news", icon: "arrow", variant: "secondary" }
  }], "7", "user-1");

  const newsInsert = newsClient.calls.find(({ sql }) => sql.includes("INSERT INTO news_items"));
  assert.match(newsInsert?.sql ?? "", /category_zh, category_en/);
  assert.equal(newsInsert?.values?.includes("学术动态"), true);
  assert.equal(newsInsert?.values?.includes("Research"), true);
  assert.match(newsInsert?.sql ?? "", /link_href, link_icon, link_variant/);
  assert.equal(newsInsert?.values?.at(-1), "secondary");
});

test("contact extra cards persist icons, links, and localized button labels", async () => {
  const client = new FakeClient();
  const repository = createPostgresSiteAdminRepository({ connect: async () => client } as never);
  await repository.replaceContactItems({
    primaryChannels: [],
    socialLinks: [],
    extraCards: [{
      icon: "map-pin",
      title: { zh: "位置", en: "Location" },
      description: { zh: "来访前请联系", en: "Contact us before visiting" },
      value: { zh: "武汉大学", en: "Wuhan University" },
      href: "https://maps.example.test",
      buttonLabel: { zh: "查看地图", en: "Open map" }
    }]
  }, "7", "user-1");

  const cardInsert = client.calls.find(({ sql }) => sql.includes("INSERT INTO contact_extra_cards"));
  assert.match(cardInsert?.sql ?? "", /icon/);
  assert.match(cardInsert?.sql ?? "", /href, button_label_zh, button_label_en/);
  assert.equal(cardInsert?.values?.includes("map-pin"), true);
  assert.equal(cardInsert?.values?.includes("https://maps.example.test"), true);
  assert.equal(cardInsert?.values?.includes("查看地图"), true);
  assert.equal(cardInsert?.values?.includes("Open map"), true);
});

test("facility replacement preserves a supplied bigint id", async () => {
  const client = new FakeClient();
  const repository = createPostgresSiteAdminRepository({ connect: async () => client } as never);

  await repository.replaceFacilityItems([{ id: "9223372036854775807", category: "quadrupeds" }], "7", "user-1");

  const facilityInsert = client.calls.find(({ sql }) => sql.includes("INSERT INTO facility_items"));
  assert.match(facilityInsert?.sql ?? "", /\(id, category_key/);
  assert.equal(facilityInsert?.values?.[0], "9223372036854775807");
});

test("failed child insert rolls back the replacement and audit", async () => {
  const client = new FakeClient();
  client.failOn = "INSERT INTO news_items";
  const repository = createPostgresSiteAdminRepository({ connect: async () => client } as never);
  await assert.rejects(repository.replaceNewsItems([{
    id: "paper-1", title: { zh: "论文", en: "Paper" },
    authors: [{ name: { en: "Alice" }, highlight: false }]
  }], "7", "user-1"), /insert failed/);
  assert.equal(client.calls.some(({ sql }) => sql.includes("INSERT INTO audit_logs")), false);
  assert.equal(client.calls.at(-1)?.sql, "ROLLBACK");
  assert.equal(client.released, true);
});

test("mutation preserves the primary error and attaches rollback and release failures", async () => {
  const primary = new Error("insert failed");
  const rollback = new Error("rollback failed");
  const release = new Error("release failed");
  const client = new FakeClient();
  client.query = async (sql: string, values?: readonly unknown[]) => {
    client.calls.push({ sql, values });
    if (sql.includes("UPDATE site_content_revisions")) return { rowCount: 1, rows: [{ revision: "8" }] };
    if (sql.includes("INSERT INTO page_content")) throw primary;
    if (sql === "ROLLBACK") throw rollback;
    return { rowCount: 1, rows: [] };
  };
  client.release = () => { client.released = true; throw release; };
  const repository = createPostgresSiteAdminRepository({ connect: async () => client } as never);

  const error = await repository.replacePage("home", {}, "7", "user-1").catch((caught) => caught);

  assert.equal(error, primary);
  assert.deepEqual((error as Error & { cleanupFailures?: unknown[] }).cleanupFailures, [rollback, release]);
});

test("asset foreign-key failures map to a safe domain error", async () => {
  const client = new FakeClient();
  client.query = async (sql: string, values?: readonly unknown[]) => {
    client.calls.push({ sql, values });
    if (sql.includes("UPDATE site_content_revisions")) return { rowCount: 1, rows: [{ revision: "8" }] };
    if (sql.includes("INSERT INTO news_items")) throw Object.assign(new Error("database detail"), { code: "23503", constraint: "news_items_image_asset_id_fkey" });
    return { rowCount: 1, rows: [] };
  };
  const repository = createPostgresSiteAdminRepository({ connect: async () => client } as never);

  await assert.rejects(repository.replaceNewsItems([{ id: "paper-1" }], "7", "user-1"), AssetReferenceError);
});

test("collection replacements use the expected transaction, delete, audit, and commit shape", async () => {
  const cases = [
    ["replaceNewsItems", [{ id: "news-1" }], "DELETE FROM news_items", "site.news.replace"],
    ["replaceFacilityItems", [{ category: "quadrupeds" }], "DELETE FROM facility_items", "site.facilities.replace"],
    ["replaceContactItems", { primaryChannels: [], socialLinks: [], extraCards: [] }, "DELETE FROM contact_primary_channels", "site.contact.replace"]
  ] as const;

  for (const [method, items, deleteSql, action] of cases) {
    const client = new FakeClient();
    const repository = createPostgresSiteAdminRepository({ connect: async () => client } as never);
    await (repository[method] as (value: any, expected: string, actor: string) => Promise<string>)(items, "7", "user-1");
    assert.equal(client.calls[0]?.sql, "BEGIN", method);
    assert.equal(client.calls.some(({ sql }) => sql.includes(deleteSql)), true, method);
    const auditCall = client.calls.find(({ sql }) => sql.includes("INSERT INTO audit_logs"));
    assert.equal(auditCall?.values?.[1], action, method);
    assert.equal(client.calls.at(-1)?.sql, "COMMIT", method);
    assert.equal(client.released, true, method);
  }
});

test("snapshot normalizes empty asset IDs from an injected public repository", async () => {
  const pool = {
    query: async (sql: string, _values?: readonly unknown[]) =>
      sql.includes("site_content_revisions") ? { rows: [] } : { rows: [] },
    connect: async () => new FakeClient()
  };
  const publicRepository = {
    getResearchItems: async () => [{ id: "paper-1", image: { assetId: "", src: "/paper.jpg" }, pdf: { assetId: "", src: "/paper.pdf" } }],
    getNewsItems: async () => [{ id: "news-1", image: null }],
    getTeamMembers: async () => [],
    getFacilityItems: async () => [{ category: "quadrupeds", image: { assetId: "", src: "/robot.jpg" } }],
    getContactItems: async () => ({ primaryChannels: [], socialLinks: [], extraCards: [] }),
    getPageContent: async () => null
  };
  const repository = createPostgresSiteAdminRepository(pool as never, { publicRepositoryFactory: () => publicRepository });
  const snapshot = await repository.getSnapshot();
  assert.equal(snapshot.facilityItems.items[0].image.assetId, null);
});
