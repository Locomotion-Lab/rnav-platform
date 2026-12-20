export type LlmMessage = { role: "user" | "assistant"; content: string };

export type LlmClient = {
  provider: "deepseek";
  model: string;
  isConfigured: () => boolean;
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
