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

test("tool planning rejects unlisted tools, invalid JSON and repeated calls", async () => {
  const client = createDeepSeekClient({ apiKey: "fixture", fetchImpl: async (_, init) => {
    const request = JSON.parse(String(init?.body));
    assert.equal(request.tools.length, 1);
    assert.equal(request.tools[0].function.name, "search_yuque");
    assert.match(request.messages[1].content, /D455/);
    return Response.json({ choices: [{ message: { tool_calls: [
      { function: { name: "search_assets", arguments: '{"query":"D455"}' } },
      { function: { name: "search_yuque", arguments: "invalid" } },
      { function: { name: "search_yuque", arguments: '{"query":"D455"}' } },
      { function: { name: "search_yuque", arguments: '{"query":"other"}' } },
    ] } }] });
  } });
  assert.deepEqual(await client.planSearch!("它的教程？", [{ role: "user", content: "D455" }], ["search_yuque"]), { search_yuque: "D455" });
});

test("selected search retries bare model, extracts late code and falls back on planner failure", async () => {
  const queries: string[] = [];
  const statuses: string[] = [];
  let assetReads = 0;
  const yuque = createYuqueClient({
    token: "fixture", apiBaseUrl: "https://example.org/api", webBaseUrl: "https://example.org",
    fetchImpl: async url => {
      const q = new URL(String(url)).searchParams.get("q");
      if (q) {
        queries.push(q);
        return Response.json({ data: q === "D455" ? [{ id: 1, url: "/org/book/doc", title: "D455" }] : [] });
      }
      return Response.json({ data: { body: "背景资料\n".repeat(900) + "## 驱动安装\n```bash\nstart-camera\n```" } });
    },
  });
  const service = createAssistantService({
    assets: { async getSnapshot() { assetReads++; return { assets: [], platforms: [] }; } },
    yuque,
    llm: { ...createDeepSeekClient({ apiKey: "fixture" }),
      async planSearch(message) {
        if (message === "D455") throw new Error("timeout");
        return { search_yuque: "D455 教程" };
      },
      async generateAnswer({ context }) { return context; },
    },
  });
  const actor = { id: "fixture", displayName: "fixture", permissions: ["lab_assets.read"] };
  const result = await service.chat({ message: "它的驱动安装步骤？", history: [], actor, onStatus: s => statuses.push(s) });
  assert.deepEqual(queries, ["D455 教程", "D455"]);
  assert.match(result.answer, /驱动安装\n```bash\nstart-camera/);
  assert.equal(assetReads, 0);
  assert.match(statuses.join(""), /正在检索语雀知识库/);
  await service.chat({ message: "D455", history: [], actor });
  assert.equal(assetReads, 1);
  await service.chat({ message: "D455", history: [], actor: { ...actor, permissions: [] } });
  assert.equal(assetReads, 1);
});

test("a new member research question does not retain an unrelated device", async () => {
  const client = createDeepSeekClient({ apiKey: "fixture", fetchImpl: async (_, init) => {
    const request = JSON.parse(String(init?.body));
    assert.deepEqual(request.tools.map((t: { function: { name: string } }) => t.function.name), ["search_members"]);
    assert.doesNotMatch(JSON.stringify(request.messages), /D455/);
    return Response.json({ choices: [{ message: { tool_calls: [
      { function: { name: "search_members", arguments: '{"query":"视觉导航"}' } },
    ] } }] });
  } });
  const result = await client.planSearch!("谁在做视觉导航？", [{ role: "user", content: "D455" }], ["search_members", "search_assets"]);
  assert.deepEqual(result, { search_members: "视觉导航" });
});

test("a late troubleshooting section outranks an introduction containing only the model", async () => {
  const { relevantExcerpt } = await import("./yuqueClient.js");
  const body = "RealSense D455 相机简介\n" + "其他内容\n".repeat(900) + "## 标定\n```bash\ncalibrate\n```";
  assert.match(relevantExcerpt(body, ["RealSense", "D455", "标定"], 1800), /标定\n```bash\ncalibrate/);
});

test("directions tool returns public descriptive fields without internal metadata", async () => {
  const assistant = createAssistantService({
    assets: { async getSnapshot() { throw new Error("unexpected"); } },
    publicSite: { getTeam: async () => ({} as never), getDirections: async () => ({
      directions: [{ title: { zh: "定位" }, capability: { zh: "视觉导航" }, internal: "private" }],
    }) },
    yuque: { isConfigured: () => false, searchDocs: async () => [], getDocExcerpt: async () => "" },
    llm: createDeepSeekClient({}),
  });
  const result = await assistant.chat({ message: "课题组有哪些研究方向？", history: [],
    actor: { id: "fixture", permissions: ["console.access"], displayName: "fixture" } });
  assert.equal(result.sources[0].href, "/directions");
  assert.match(result.answer, /视觉导航/);
  assert.doesNotMatch(JSON.stringify(result), /private/);
});
