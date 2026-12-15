import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";

export type VertexAiMessage = { role: "user" | "assistant"; content: string };

type ServiceAccount = {
  client_email: string;
  private_key: string;
  project_id?: string;
  token_uri?: string;
};

export type VertexAiClientOptions = {
  credentialsFile?: string;
  credentialsJson?: string;
  projectId?: string;
  location?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

function base64Url(input: string | Buffer) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function loadServiceAccount(options: VertexAiClientOptions): ServiceAccount | null {
  try {
    const raw = options.credentialsJson?.trim()
      ? options.credentialsJson.trim()
      : options.credentialsFile?.trim()
        ? readFileSync(options.credentialsFile.trim(), "utf8")
        : "";
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    if (typeof parsed.client_email !== "string" || typeof parsed.private_key !== "string") return null;
    return {
      client_email: parsed.client_email,
      private_key: parsed.private_key,
      project_id: typeof parsed.project_id === "string" ? parsed.project_id : undefined,
      token_uri: typeof parsed.token_uri === "string" ? parsed.token_uri : "https://oauth2.googleapis.com/token",
    };
  } catch {
    return null;
  }
}

export function createVertexAiClient(options: VertexAiClientOptions) {
  const fetchFn = options.fetchImpl ?? fetch;
  const location = options.location?.trim() || "global";
  const model = options.model?.trim() || "gemini-2.5-flash";
  const timeoutMs = options.timeoutMs ?? 25_000;
  let cachedToken: { token: string; expiresAt: number } | null = null;

  function resolveAccount() {
    const account = loadServiceAccount(options);
    if (!account) return null;
    const projectId = options.projectId?.trim() || account.project_id;
    if (!projectId) return null;
    return { account, projectId };
  }

  async function getAccessToken(account: ServiceAccount): Promise<string> {
    const now = Date.now();
    if (cachedToken && cachedToken.expiresAt - 60_000 > now) return cachedToken.token;
    const iat = Math.floor(now / 1000);
    const exp = iat + 3600;
    const tokenUri = account.token_uri || "https://oauth2.googleapis.com/token";
    const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claimSet = base64Url(JSON.stringify({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/cloud-platform",
      aud: tokenUri,
      iat,
      exp,
    }));
    const signer = createSign("RSA-SHA256");
    signer.update(`${header}.${claimSet}`);
    const signature = base64Url(signer.sign(account.private_key));
    const assertion = `${header}.${claimSet}.${signature}`;

    const response = await fetchFn(tokenUri, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error(`Vertex AI OAuth token exchange failed (${response.status})`);
    }
    const payload = (await response.json()) as { access_token?: string; expires_in?: number };
    if (!payload.access_token) throw new Error("Vertex AI OAuth response missing access_token");
    cachedToken = {
      token: payload.access_token,
      expiresAt: now + (Number(payload.expires_in) || 3600) * 1000,
    };
    return cachedToken.token;
  }

  function endpoint(projectId: string) {
    const host = location === "global"
      ? "https://aiplatform.googleapis.com"
      : `https://${location}-aiplatform.googleapis.com`;
    return `${host}/v1/projects/${encodeURIComponent(projectId)}/locations/${encodeURIComponent(location)}/publishers/google/models/${encodeURIComponent(model)}:generateContent`;
  }

  return {
    model,
    location,
    isConfigured: () => Boolean(resolveAccount()),
    async generateAnswer(input: {
      systemPrompt: string;
      history: VertexAiMessage[];
      message: string;
      context: string;
    }): Promise<string> {
      const resolved = resolveAccount();
      if (!resolved) throw new Error("Vertex AI credentials are not configured");
      const accessToken = await getAccessToken(resolved.account);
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
      const response = await fetchFn(endpoint(resolved.projectId), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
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
        throw new Error(`Vertex AI generateContent failed (${response.status})`);
      }
      const payload = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = payload.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? "")
        .join("")
        .trim();
      if (!text) throw new Error("Vertex AI returned empty content");
      return text;
    },
  };
}

export type VertexAiClient = ReturnType<typeof createVertexAiClient>;
