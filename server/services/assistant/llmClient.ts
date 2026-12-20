export type LlmMessage = { role: "user" | "assistant"; content: string };

const descriptions = {
  search_yuque: "查询课题组知识库中的教程、配置、手册、报错与实验经验",
  search_assets: "查询设备或实验平台的型号、位置及基本资料",
  search_directions: "查询课题组公开研究方向、技术能力、应用场景。概览查询用研究方向作为关键词",
  search_members: "查询团队成员的公开简介、姓名和研究兴趣",
};
export type SearchTool = keyof typeof descriptions;
export type SearchPlan = Partial<Record<SearchTool, string>>;

export type LlmClient = {
  provider: "deepseek";
  model: string;
  isConfigured: () => boolean;
  planSearch?: (message: string, history: LlmMessage[], allowed: SearchTool[], signal?: AbortSignal) => Promise<SearchPlan>;
  generateAnswer: (input: {
    systemPrompt: string;
    history: LlmMessage[];
    message: string;
    context: string;
    signal?: AbortSignal;
    onToken?: (text: string) => void;
  }) => Promise<string>;
};

export type DeepSeekClientOptions = {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

export function createDeepSeekClient(options: DeepSeekClientOptions): LlmClient {
  const baseUrl = (options.baseUrl?.trim() || "https://api.deepseek.com/v1").replace(/\/+$/, "");
  const apiKey = options.apiKey?.trim() || "";
  const model = options.model?.trim() || "deepseek-chat";
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 25_000;

  return {
    provider: "deepseek",
    model,
    isConfigured: () => Boolean(apiKey),
    async planSearch(message, history, allowed, signal) {
      if (!apiKey || !allowed.length) return {};
      // A self-contained research interest question starts a new topic.
      const memberTopic = message.match(/^(?:请问|课题组|组里|实验室)*(?:谁|哪些人|哪些成员)(?:在做|在研究|研究|从事)(.{2,40})[？?]?$/);
      const membersOnly = memberTopic && allowed.includes("search_members")
        && !/它|这个|该|上述|设备|平台|教程|文档|以及|还有|[，,、]/.test(message);
      if (membersOnly) {
        allowed = ["search_members"];
        history = [];
      }
      const response = await fetchFn(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        signal: AbortSignal.any([AbortSignal.timeout(Math.min(timeoutMs, 4500)), ...(signal ? [signal] : [])]),
        body: JSON.stringify({
          model, temperature: 0, max_tokens: 320, tool_choice: "auto",
          messages: [
            { role: "system", content: "仅选择必要的检索工具，不回答问题。当前问题优先，仅在出现指代或省略时引用历史。切换话题时不得沿用之前的设备、型号或工具。仅问教程、使用步骤、报错时只查 search_yuque；仅问设备位置时只查 search_assets；仅问人员时只查 search_members。明确涉及多项需求才选多个工具。每种工具最多调用一次。query 用简短的资料标题、姓名或准确型号，保留大小写和编号，去掉问句和无关词。不得提交凭证、个人联系方式或历史回答原文。" },
            ...history.slice(-6).map(({ role, content }) => ({ role, content: content.slice(0, 500) })),
            { role: "user", content: message },
          ],
          tools: allowed.map(name => ({ type: "function", function: {
            name, description: descriptions[name],
            parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false },
          } })),
        }),
      });
      if (!response.ok) return {};
      const payload = await response.json() as { choices?: { message?: { tool_calls?: { function?: { name: SearchTool; arguments: string } }[] } }[] };
      const plan: SearchPlan = {};
      for (const call of payload.choices?.[0]?.message?.tool_calls?.slice(0, 3) ?? []) {
        const fn = call.function;
        if (!fn || !allowed.includes(fn.name) || plan[fn.name]) continue;
        try {
          const args = JSON.parse(fn.arguments);
          if (Object.keys(args).length !== 1 || typeof args.query !== "string") continue;
          const q = args.query.trim();
          if (q && q.length <= 80 && !/[\r\n]/.test(q)) plan[fn.name] = q;
        } catch { /* Ignore malformed tool arguments. */ }
      }
      return plan;
    },
    async generateAnswer(input) {
      if (!apiKey) throw new Error("DeepSeek API key is not configured");
      const messages = [
        { role: "system", content: input.systemPrompt },
        ...input.history.slice(-6).map((item) => ({ role: item.role, content: item.content })),
        { role: "user", content: `${input.context}\n\n用户问题：${input.message}` },
      ];
      const response = await fetchFn(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.2,
          max_tokens: 1500,
          stream: Boolean(input.onToken),
        }),
        signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(input.signal ? [input.signal] : [])]),
      });
      if (!response.ok) {
        throw new Error(`DeepSeek chat completions failed (${response.status})`);
      }
      if (input.onToken && response.body) {
        let pending = "";
        let answer = "";
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        try {
          while (true) {
            const chunk = await reader.read();
            if (chunk.done) throw new Error("Incomplete model stream");
            const lines = (pending + chunk.value).split("\n");
            pending = lines.pop()!;
            for (const line of lines) {
              if (!line.startsWith("data:")) continue;
              const data = line.slice(5).trim();
              if (data === "[DONE]" && answer.trim()) return answer;
              const token = JSON.parse(data).choices?.[0]?.delta?.content;
              if (typeof token === "string" && token) {
                answer += token;
                input.onToken(token);
              }
            }
          }
        } finally {
          await reader.cancel().catch(() => {});
        }
      }
      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = payload.choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error("DeepSeek API returned empty content");
      return text;
    },
  };
}
