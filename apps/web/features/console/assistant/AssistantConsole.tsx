"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ConsoleStatusBadge } from "@/features/console/ui/ConsoleStatusBadge";

type SourceStatus = {
  id: "equipment" | "yuque" | "remote-use";
  status: "available" | "forbidden" | "unconfigured";
  href?: string;
};

type LlmProvider = "vertex-ai" | "google-ai-studio" | "openai-compatible";

type Capabilities = {
  sources: SourceStatus[];
  model?: {
    provider: LlmProvider;
    configured: boolean;
    model: string;
  };
  canRequestChanges: boolean;
  writeToolsEnabled: false;
};

const providerLabels: Record<LlmProvider, string> = {
  "vertex-ai": "Vertex AI",
  "google-ai-studio": "Google AI Studio",
  "openai-compatible": "OpenAI 兼容",
};

type AssistantSource = {
  id: string;
  kind: "equipment" | "platform" | "yuque" | "member";
  title: string;
  subtitle: string;
  excerpt: string;
  href: string;
  external: boolean;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode?: LlmProvider | "retrieval-only";
  model?: string;
  notice?: string;
  sources?: AssistantSource[];
};

const QUICK_PROMPTS = [
  "RealSense 相机怎么使用？",
  "课题组目前有哪些闲置设备？",
  "实验平台有哪些？",
  "RUAV 搭建手册在哪里？",
];

const sourceLabels: Record<SourceStatus["id"], string> = {
  equipment: "设备台账",
  yuque: "语雀知识库",
  "remote-use": "远程服务器",
};

const kindLabels: Record<AssistantSource["kind"], string> = {
  equipment: "设备",
  platform: "平台",
  yuque: "语雀文档",
  member: "成员资料",
};

function isSafeHref(href: string, external: boolean) {
  if (!href) return false;
  if (!external) return href.startsWith("/") && !href.startsWith("//");
  return /^https:\/\//i.test(href);
}

export function AssistantConsole() {
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    fetch("/api/assistant/capabilities", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.sources)) setCapabilities(data as Capabilities);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  async function send(text?: string) {
    const query = (text ?? input).trim();
    if (!query || sending) return;
    setError("");
    seqRef.current += 1;
    const userMessage: ChatMessage = {
      id: `user-${seqRef.current}`,
      role: "user",
      content: query,
    };
    const history = messages.slice(-6).map((item) => ({
      role: item.role,
      content: item.content,
    }));
    setMessages((prev) => [...prev, userMessage]);
    if (!text) setInput("");
    setSending(true);

    try {
      const response = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: query, history }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        answer?: string;
        mode?: LlmProvider | "retrieval-only";
        model?: string;
        notice?: string;
        sources?: AssistantSource[];
        error?: string;
      };
      if (!response.ok || typeof payload.answer !== "string") {
        throw new Error(payload.error || `请求失败（${response.status}）`);
      }
      seqRef.current += 1;
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${seqRef.current}`,
          role: "assistant",
          content: payload.answer!,
          mode: payload.mode,
          model: payload.model,
          notice: payload.notice,
          sources: Array.isArray(payload.sources) ? payload.sources : [],
        },
      ]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "小砺暂时无法响应，请稍后重试。");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="border-b border-slate-200 pb-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-700">
              Xiaoli Assistant · Read-only
            </p>
            <h1 className="mt-1 font-serif text-3xl font-bold text-slate-950">
              小砺智能体
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              只读检索课题组语雀知识库、设备与实验平台台账、成员公开资料，所有回答均附可核验来源链接。
            </p>
          </div>
          {messages.length ? (
            <button
              className="border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-cyan-600 hover:text-cyan-800"
              disabled={sending}
              onClick={() => {
                setMessages([]);
                setError("");
              }}
              type="button"
            >
              清空对话
            </button>
          ) : null}
        </div>
        {capabilities ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {capabilities.sources.map((src) => (
              <ConsoleStatusBadge
                key={src.id}
                tone={
                  src.status === "available"
                    ? "success"
                    : src.status === "forbidden"
                      ? "warning"
                      : "neutral"
                }
              >
                {sourceLabels[src.id]}：
                {src.status === "available"
                  ? "已接入"
                  : src.status === "forbidden"
                    ? "无读取权限"
                    : "未配置"}
              </ConsoleStatusBadge>
            ))}
            {capabilities.model ? (
              <ConsoleStatusBadge tone={capabilities.model.configured ? "info" : "neutral"}>
                {providerLabels[capabilities.model.provider]} ({capabilities.model.model})：
                {capabilities.model.configured ? "已就绪" : "检索摘要模式"}
              </ConsoleStatusBadge>
            ) : null}
            <ConsoleStatusBadge tone="neutral">只读问答</ConsoleStatusBadge>
          </div>
        ) : null}
      </header>

      <section className="min-h-[360px] space-y-5">
        {!messages.length ? (
          <div className="border border-slate-200 bg-slate-50/70 p-6">
            <p className="text-sm font-semibold text-slate-900">试试这样问小砺：</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  className="border border-slate-300 bg-white px-3 py-2 text-left text-sm text-slate-700 transition hover:border-cyan-600 hover:text-cyan-900"
                  disabled={sending}
                  key={prompt}
                  onClick={() => void send(prompt)}
                  type="button"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {messages.map((message) => (
          <article
            className={
              message.role === "user"
                ? "ml-auto max-w-2xl border border-blue-950/15 bg-blue-950 px-4 py-3 text-sm text-white"
                : "border border-slate-200 bg-white p-5 text-sm text-slate-900"
            }
            key={message.id}
          >
            <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
              <span className={message.role === "user" ? "text-cyan-200" : "font-semibold text-cyan-800"}>
                {message.role === "user" ? "我" : "小砺"}
              </span>
              {message.role === "assistant" && message.mode ? (
                <span className="text-slate-400">
                  {message.mode === "retrieval-only"
                    ? "只读检索摘要"
                    : `${providerLabels[message.mode]} · ${message.model ?? ""}`}
                </span>
              ) : null}
            </div>
            <div className="whitespace-pre-wrap break-words leading-6">{message.content}</div>
            {message.notice ? (
              <p className="mt-3 border-t border-slate-100 pt-2 text-xs text-amber-700">
                {message.notice}
              </p>
            ) : null}
            {message.sources && message.sources.length > 0 ? (
              <div className="mt-4 border-t border-slate-200 pt-3">
                <p className="text-xs font-semibold text-slate-500">
                  参考来源（{message.sources.length}）
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {message.sources.map((source, index) => {
                    const safe = isSafeHref(source.href, source.external);
                    const cardBody = (
                      <>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-cyan-800">
                          <span className="font-semibold">
                            [{index + 1}] {kindLabels[source.kind]}
                          </span>
                          <span>{source.external ? "语雀 ↗" : "站内 →"}</span>
                        </div>
                        <p className="mt-1 truncate text-xs font-semibold text-slate-900">
                          {source.title}
                        </p>
                        {source.subtitle ? (
                          <p className="mt-0.5 truncate text-[11px] text-slate-500">
                            {source.subtitle}
                          </p>
                        ) : null}
                      </>
                    );
                    if (!safe) {
                      return (
                        <div className="border border-slate-200 bg-slate-50 p-2.5" key={source.id}>
                          {cardBody}
                        </div>
                      );
                    }
                    return source.external ? (
                      <a
                        className="block border border-slate-200 bg-slate-50/70 p-2.5 transition hover:border-cyan-600 hover:bg-white"
                        href={source.href}
                        key={source.id}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        {cardBody}
                      </a>
                    ) : (
                      <Link
                        className="block border border-slate-200 bg-slate-50/70 p-2.5 transition hover:border-cyan-600 hover:bg-white"
                        href={source.href}
                        key={source.id}
                      >
                        {cardBody}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </article>
        ))}

        {sending ? (
          <div className="border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            小砺正在检索设备台账与语雀知识库…
          </div>
        ) : null}
        {error ? (
          <p className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            {error}
          </p>
        ) : null}
        <div ref={endRef} />
      </section>

      <form
        className="sticky bottom-0 border border-slate-300 bg-white p-3 shadow-sm"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <textarea
          aria-label="向小砺提问"
          className="w-full resize-none bg-transparent text-sm text-slate-950 outline-none placeholder:text-slate-400"
          disabled={sending}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void send();
            }
          }}
          placeholder="输入问题，例如：RealSense 相机放在哪？怎么标定？按 Enter 发送，Shift+Enter 换行"
          rows={3}
          value={input}
        />
        <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2">
          <span className="text-xs text-slate-400">
            仅限只读查询，不会修改设备状态或执行服务器命令
          </span>
          <button
            className="bg-blue-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-400"
            disabled={sending || !input.trim()}
            type="submit"
          >
            {sending ? "检索中…" : "发送"}
          </button>
        </div>
      </form>
    </div>
  );
}
