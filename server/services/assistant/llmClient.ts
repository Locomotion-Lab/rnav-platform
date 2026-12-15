import { createVertexAiClient, type VertexAiClientOptions, type VertexAiMessage } from "./vertexAiClient.js";

export type LlmProvider = "vertex-ai" | "google-ai-studio" | "openai-compatible";
export type LlmMessage = VertexAiMessage;

export type LlmClient = {
  provider: LlmProvider;
  model: string;
  isConfigured: () => boolean;
  generateAnswer: (input: {
    systemPrompt: string;
    history: LlmMessage[];
    message: string;
    context: string;
  }) => Promise<string>;
};

export type OpenAiCompatibleOptions = {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

export type GoogleAiStudioOptions = {
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

export function createOpenAiCompatibleClient(options: OpenAiCompatibleOptions): LlmClient {
  const baseUrl = (options.baseUrl?.trim() || "https://api.deepseek.com/v1").replace(/\/+$/, "");
  const apiKey = options.apiKey?.trim() || "";
  const model = options.model?.trim() || "deepseek-chat";
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 25_000;

  return {
    provider: "openai-compatible",
    model,
    isConfigured: () => Boolean(apiKey),
    async generateAnswer(input) {
      if (!apiKey) throw new Error("OpenAI-compatible API key is not configured");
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
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        throw new Error(`OpenAI-compatible chat completions failed (${response.status})`);
      }
      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = payload.choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error("OpenAI-compatible API returned empty content");
      return text;
    },
  };
}

export function createGoogleAiStudioClient(options: GoogleAiStudioOptions): LlmClient {
  const apiKey = options.apiKey?.trim() || "";
  const model = options.model?.trim() || "gemini-2.5-flash";
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 25_000;

  return {
    provider: "google-ai-studio",
    model,
    isConfigured: () => Boolean(apiKey),
    async generateAnswer(input) {
      if (!apiKey) throw new Error("Google AI Studio API key is not configured");
      const contents = [
        ...input.history.slice(-6).map((item) => ({
          role: item.role === "assistant" ? "model" : "user",
          parts: [{ text: item.content }],
        })),
        {
          role: "user",
          parts: [{ text: `${input.context}\n\n用户问题：${input.message}` }],
        },
      ];
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const response = await fetchFn(url, {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: input.systemPrompt }] },
          contents,
          generationConfig: { temperature: 0.2, maxOutputTokens: 1500 },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        throw new Error(`Google AI Studio generateContent failed (${response.status})`);
      }
      const payload = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = payload.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? "")
        .join("")
        .trim();
      if (!text) throw new Error("Google AI Studio returned empty content");
      return text;
    },
  };
}

export function createLlmClient(options: {
  provider?: "auto" | LlmProvider;
  vertexAi?: VertexAiClientOptions;
  googleAiStudio?: GoogleAiStudioOptions;
  openAiCompatible?: OpenAiCompatibleOptions;
}): LlmClient {
  const vertex = { provider: "vertex-ai" as const, ...createVertexAiClient(options.vertexAi ?? {}) };
  const aiStudio = createGoogleAiStudioClient(options.googleAiStudio ?? {});
  const openAi = createOpenAiCompatibleClient(options.openAiCompatible ?? {});

  if (options.provider === "vertex-ai") return vertex;
  if (options.provider === "google-ai-studio") return aiStudio;
  if (options.provider === "openai-compatible") return openAi;

  if (openAi.isConfigured()) return openAi;
  if (aiStudio.isConfigured()) return aiStudio;
  return vertex;
}
