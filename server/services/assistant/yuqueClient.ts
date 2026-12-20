export type YuqueSearchHit = {
  id: string;
  title: string;
  info: string;
  summary: string;
  path: string;
  url: string;
};

export type YuqueClientOptions = {
  apiBaseUrl: string;
  webBaseUrl: string;
  token?: string;
  excludedPathPrefixes?: string[];
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

function cleanMarkup(text: string) {
  return text
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export function relevantExcerpt(body: string, terms: string[], limit: number) {
  const text = body.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\r\n/g, "\n").trim();
  if (!terms.length) return cleanMarkup(text).slice(0, limit);
  const keys = [...new Set(terms.map(t => t.toLowerCase()).filter(t => t.length >= 2))];
  // A model name often appears only in the introduction. Prefer the requested
  // operation over that introductory mention when they occur far apart.
  const weights = keys.map(key => ({
    key,
    weight: /^(安装|配置|启动|标定|驱动|报错|故障|排查|接线)$/.test(key) ? 16 : Math.min(12, key.length),
  }));
  let best = 0, start = 0;
  const step = Math.max(1, Math.floor(limit / 2));
  for (let i = 0; i < text.length; i += step) {
    const part = text.slice(i, i + limit).toLowerCase();
    const score = weights.reduce((n, { key, weight }) => n + (part.includes(key) ? weight : 0), 0);
    if (score > best) { best = score; start = i; }
  }
  if (start) {
    const previous = text.lastIndexOf("\n", start - 1) + 1;
    if (start - previous < 100 && text.length - previous <= limit) start = previous;
  }
  return text.slice(start, start + limit).trim();
}

export function createYuqueClient(options: YuqueClientOptions) {
  const apiBase = options.apiBaseUrl.replace(/\/+$/, "");
  const webBase = options.webBaseUrl.replace(/\/+$/, "");
  const token = options.token?.trim() || "";
  const excluded = (options.excludedPathPrefixes ?? ["/qnec8z/"]).map((prefix) =>
    prefix.startsWith("/") ? prefix.toLowerCase() : `/${prefix.toLowerCase()}`,
  );
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 6_000;

  function isExcluded(docPath: string) {
    const normalized = (docPath.startsWith("/") ? docPath : `/${docPath}`).toLowerCase();
    return excluded.some((prefix) => normalized.startsWith(prefix));
  }

  function headers() {
    return {
      "X-Auth-Token": token,
      "User-Agent": "RNAV-Xiaoli/1.0",
      Accept: "application/json",
    };
  }

  return {
    isConfigured: () => Boolean(token),
    async searchDocs(query: string, limit = 5, signal?: AbortSignal): Promise<YuqueSearchHit[]> {
      const q = query.trim();
      if (!token || !q) return [];
      const response = await fetchFn(
        `${apiBase}/search?q=${encodeURIComponent(q)}&type=doc`,
        { headers: headers(), signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]) },
      );
      if (!response.ok) return [];
      const payload = (await response.json()) as { data?: Array<Record<string, unknown>> };
      const rows = Array.isArray(payload.data) ? payload.data : [];
      const hits: YuqueSearchHit[] = [];
      for (const row of rows) {
        const rawPath = typeof row.url === "string" ? row.url.trim() : "";
        if (!rawPath || isExcluded(rawPath)) continue;
        const normalizedPath = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
        hits.push({
          id: String(row.id ?? normalizedPath),
          title: cleanMarkup(typeof row.title === "string" ? row.title : "未命名文档"),
          info: cleanMarkup(typeof row.info === "string" ? row.info : ""),
          summary: cleanMarkup(typeof row.summary === "string" ? row.summary : "").slice(0, 320),
          path: normalizedPath,
          url: `${webBase}${normalizedPath}`,
        });
        if (hits.length >= limit) break;
      }
      return hits;
    },
    async getDocExcerpt(docPath: string, maxChars = 1_600, terms: string[] = [], signal?: AbortSignal): Promise<string> {
      if (!token || !docPath || isExcluded(docPath)) return "";
      const parts = docPath.replace(/^\/+/, "").split("/").filter(Boolean);
      if (parts.length < 3) return "";
      const namespace = `${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}`;
      const slug = encodeURIComponent(parts[2]);
      const response = await fetchFn(
        `${apiBase}/repos/${namespace}/docs/${slug}`,
        { headers: headers(), signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]) },
      );
      if (!response.ok) return "";
      const payload = (await response.json()) as { data?: { body?: unknown } };
      const body = typeof payload.data?.body === "string" ? payload.data.body : "";
      return relevantExcerpt(body, terms, maxChars);
    },
  };
}

export type YuqueClient = ReturnType<typeof createYuqueClient>;
