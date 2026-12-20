import assert from "node:assert/strict";
import test from "node:test";
import { createAssistantService } from "./assistantService.js";
import { createDeepSeekClient } from "./llmClient.js";
import { createYuqueClient } from "./yuqueClient.js";

test("yuque client filters excluded personal prefixes and fetches doc excerpts", async () => {
  const calls: string[] = [];
  const client = createYuqueClient({
    apiBaseUrl: "https://liesmars-motion.yuque.com/api/v2",
    webBaseUrl: "https://liesmars-motion.yuque.com",
    token: "test-token",
    excludedPathPrefixes: ["/qnec8z/"],
    fetchImpl: (async (url: string | URL) => {
      const target = String(url);
      calls.push(target);
      if (target.includes("/search?")) {
        return new Response(JSON.stringify({
          data: [
            { id: 1, title: "私人笔记", info: "个人", summary: "私密", url: "/qnec8z/book/private" },
            { id: 2, title: "<em>RealSense</em> 相机", info: "公共区 / 实验室", summary: "<em>D455</em> 使用指南", url: "/org-wiki/zasf4y/doc1" },
          ],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        data: { body: "# 标题\n![img](https://example.com/a.png)\nD455 标定步骤与驱动安装说明。" },
      }), { status: 200 });
    }) as typeof fetch,
  });

  assert.equal(client.isConfigured(), true);
  const hits = await client.searchDocs("RealSense", 5);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].title, "RealSense 相机");
  assert.equal(hits[0].url, "https://liesmars-motion.yuque.com/org-wiki/zasf4y/doc1");
  const excerpt = await client.getDocExcerpt(hits[0].path);
  assert.match(excerpt, /D455 标定步骤/);
  assert.doesNotMatch(excerpt, /example\.com\/a\.png/);
  assert.equal(await client.getDocExcerpt("/qnec8z/book/private"), "");
  assert.equal(calls.length, 2);
});

test("deepseek client calls chat completions and returns grounded text", async () => {
  const calls: string[] = [];
  const client = createDeepSeekClient({
    baseUrl: "https://api.deepseek.com/v1",
    apiKey: "sk-test",
    model: "deepseek-chat",
    fetchImpl: (async (url: string | URL) => {
      calls.push(String(url));
      return new Response(JSON.stringify({
        choices: [{ message: { content: "RealSense D455 位于 507-A 柜 [1]。" } }],
      }), { status: 200 });
    }) as typeof fetch,
  });

  assert.equal(client.isConfigured(), true);
  const answer = await client.generateAnswer({
    systemPrompt: "sys",
    history: [],
    message: "D455 在哪？",
    context: "[1] D455",
  });
  assert.match(answer, /507-A 柜/);
  assert.equal(calls[0], "https://api.deepseek.com/v1/chat/completions");
});

test("assistant service combines authorized sources, cites links, and falls back when DeepSeek is unconfigured", async () => {
  const audited: unknown[] = [];
  const service = createAssistantService({
    assets: {
      async getSnapshot() {
        return {
          assets: [{
            code: "CAM-1",
            name: { zh: "RealSense D455", en: "RealSense D455" },
            deviceTypeName: "深度相机",
            manufacturer: "Intel",
            model: "D455",
            displayState: "idle",
            storageLocation: "507-A 柜",
            currentPlatformCode: null,
            manualUrl: "https://example.com/d455",
            tutorialUrl: "https://liesmars-motion.yuque.com/org/doc",
            vendorSerial: "PRIVATE-SN",
            borrowerContact: "PRIVATE-PHONE",
          }],
          platforms: [],
        };
      },
    },
    publicSite: {
      async getTeam() {
        return {
          faculty: [{ slug: "prof-li", name: { zh: "李教授", en: "Prof. Li" }, role: { zh: "负责人", en: "PI" }, bio: { zh: "机器人导航", en: "" } }],
          students: [],
          alumni: [],
        } as never;
      },
    },
    yuque: {
      isConfigured: () => true,
      searchDocs: async () => [{
        id: "101",
        title: "RealSense 相机教程",
        info: "公共区 / 实验室",
        summary: "驱动安装与标定",
        path: "/org/book/d455",
        url: "https://liesmars-motion.yuque.com/org/book/d455",
      }],
      getDocExcerpt: async () => "支持 USB3.0 接入并标定。",
    },
    llm: createDeepSeekClient({}),
    pool: {
      query: async (_sql: string, values?: unknown[]) => {
        audited.push(values);
        return { rows: [], rowCount: 1 };
      },
    } as never,
  });

  const memberResult = await service.chat({
    message: "RealSense D455 相机在哪？",
    history: [],
    actor: { id: "u1", displayName: "张三", permissions: ["console.access", "lab_assets.read"] },
  });
  assert.equal(memberResult.mode, "retrieval-only");
  assert.equal(memberResult.sources.some((s) => s.kind === "yuque" && s.external), true);
  assert.equal(memberResult.sources.some((s) => s.kind === "equipment" && s.href === "/console/lab-assets?asset=CAM-1"), true);
  assert.doesNotMatch(JSON.stringify(memberResult), /PRIVATE-SN|PRIVATE-PHONE/);
  assert.equal(audited.length, 1);

  const alumniResult = await service.chat({
    message: "RealSense D455 相机在哪？",
    history: [],
    actor: { id: "u2", displayName: "校友", permissions: ["console.access"] },
  });
  assert.equal(alumniResult.sources.some((s) => s.kind === "equipment"), false);
  assert.equal(alumniResult.sources.some((s) => s.kind === "yuque"), true);
});

test("streamed answers preserve split UTF-8 and reject incomplete responses", async () => {
  const tokens: string[] = [];
  const input = { systemPrompt: "", history: [], message: "test", context: "", onToken: (s: string) => tokens.push(s) };
  const client = (suffix: string) => createDeepSeekClient({
    apiKey: "fixture",
    fetchImpl: async () => new Response(new ReadableStream({
      start(controller) {
        const bytes = new TextEncoder().encode('data: {"choices":[{"delta":{"content":"小砺"}}]}\r\n\r\n' + suffix);
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    })),
  });
  assert.equal(await client("data: [DONE]\n\n").generateAnswer(input), "小砺");
  assert.deepEqual(tokens, ["小砺"]);
  await assert.rejects(client("").generateAnswer(input), /Incomplete/);
});

test("follow-ups reuse a model identifier without overriding a new model", async () => {
  const { retrievalQuery } = await import("./assistantService.js");
  const history = [{ role: "user" as const, content: "D455 的教程" }];
  assert.equal(retrievalQuery("它放在哪？", history), "D455");
  assert.equal(retrievalQuery("这台 D435 呢？", history), "这台 D435 呢？");
});
