import { once } from "node:events";
import { createApp } from "../../app.js";
import { createAssistantRouter } from "../../routes/assistant.js";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { conversations } from "./conversations.js";
import type { AssistantChatResult } from "./assistantService.js";

const url = process.env.RNAV_ASSISTANT_TEST_DATABASE;
test("conversation ownership, permission changes, concurrent saves and cascade deletion", { skip: !url }, async () => {
  const schema = "assistant_test_" + randomUUID().replaceAll("-", "");
  const pool = new Pool({ connectionString: url, options: "-c search_path=" + schema });
  try {
    await pool.query("CREATE SCHEMA " + schema);
    await pool.query("CREATE TABLE users (id uuid PRIMARY KEY)");
    await pool.query(await readFile(new URL("../../db/migrations/051_assistant_conversations.sql", import.meta.url), "utf8"));
    const id = randomUUID(), other = randomUUID();
    await pool.query("INSERT INTO users VALUES ($1), ($2)", [id, other]);
    const mine = conversations(pool, { id, permissions: ["lab_assets.read"] });
    const theirs = conversations(pool, { id: other, permissions: ["lab_assets.write"] });
    const answer: AssistantChatResult = { answer: "回答", model: "fixture", mode: "retrieval-only", sources: [] };
    const first = await mine.save("你好", answer);
    assert.equal(first.revision, 1);
    assert.deepEqual(await theirs.list(), []);
    assert.deepEqual(await theirs.read(first.id), []);
    assert.equal(await theirs.rename(first.id, "test"), 0);
    assert.equal(await theirs.remove(first.id), 0);
    assert.equal(await theirs.save("test", answer, first), undefined);
    assert.equal(await mine.rename(first.id, "测试"), 1);
    assert.equal((await mine.list())[0].title, "测试");
    answer.sources.push({ id: "1", title: "设备", kind: "equipment", excerpt: "secret", subtitle: "", href: "/", external: false });
    const saved = await Promise.all([mine.save("追问", answer, first), mine.save("追问", answer, first)]);
    assert.equal(saved.filter(Boolean).length, 1);
    const turns = await mine.read(first.id);
    assert.equal(turns.length, 2);
    assert.equal(turns[1].answer.sources[0].excerpt, "");
    assert.deepEqual(await conversations(pool, { id, permissions: [] }).read(first.id), []);
    assert.equal(await mine.remove(first.id), 1);
    assert.equal((await pool.query("SELECT * FROM assistant_turns")).rowCount, 0);
    const router = createAssistantRouter((req, _res, next) => {
      req.authUser = { id: req.get("x-other") ? other : id, username: "fixture", displayName: "fixture",
        baseTier: "normal", permissions: ["console.access"] };
      next();
    }, { async getSnapshot() { throw new Error("Unexpected asset access"); } }, { pool });
    const server = createApp({ routers: [router], health: { database: async () => true } }).listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const origin = "http://127.0.0.1:" + address.port;
      const root = origin + "/api/assistant/";
      const headers = { origin, "content-type": "application/json", accept: "application/x-ndjson" };
      const chat = async (conversation: unknown) => fetch(root + "chat", {
        method: "POST", headers, body: JSON.stringify({ message: "你好", conversation }),
      });
      const readChat = async (ref: unknown) => {
        const payload = await (await chat(ref)).json() as { result: { conversation: { id: string; revision: number } } };
        return payload.result.conversation;
      };
      const initial = await readChat(null);
      const path = root + "conversations/" + initial.id;
      assert.equal((await fetch(path, { headers: { "x-other": "1" } })).status, 404);
      assert.equal((await fetch(path, { method: "DELETE" })).status, 403);
      assert.equal((await fetch(path, { method: "PATCH", headers, body: JSON.stringify({ title: "新标题" }) })).status, 204);
      const ref = { id: initial.id, revision: 1 };
      assert.equal((await readChat(ref)).revision, 2);
      assert.equal((await chat(ref)).status, 409);
      assert.equal((await (await fetch(path)).json() as unknown[]).length, 2);
      assert.equal((await fetch(path, { method: "DELETE", headers })).status, 204);
      assert.equal((await fetch(path)).status, 404);
    } finally {
      server.close();
    }
  } finally {
    await pool.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
    await pool.end();
  }
});
