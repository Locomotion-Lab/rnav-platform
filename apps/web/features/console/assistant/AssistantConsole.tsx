"use client";

import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Image from "next/image";
import Link from "next/link";

type SourceStatus = {
  id: "equipment" | "yuque" | "remote-use";
  status: "available" | "forbidden" | "unconfigured";
  href?: string;
};

type Capabilities = {
  sources: SourceStatus[];
  model?: {
    provider: "deepseek";
    configured: boolean;
    model: string;
  };
  canRequestChanges: boolean;
  writeToolsEnabled: false;
};

type AssistantSource = {
  id: string;
  kind: "equipment" | "platform" | "yuque" | "member" | "direction";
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
  mode?: "deepseek" | "retrieval-only";
  model?: string;
  notice?: string;
  sources?: AssistantSource[];
};

const QUICK_PROMPTS = [
  { title: "RealSense 相机怎么用？", desc: "查语雀教程、驱动与存放位置" },
  { title: "课题组有哪些研究方向？", desc: "了解研究内容和应用场景" },
  { title: "课题组有哪些实验平台？", desc: "了解机器狗、无人机平台配置" },
  { title: "RUAV 搭建手册在哪里？", desc: "定位课题组知识库相关文档" },
];

const kindLabels: Record<AssistantSource["kind"], string> = {
  equipment: "设备",
  platform: "平台",
  yuque: "语雀",
  member: "成员",
  direction: "研究方向",
};

function Avatar({ size }: { size: number }) {
  return <Image src="/brand/xiaoli/avatar.webp" alt="" width={size} height={size} unoptimized className="shrink-0 self-start" />;
}

function CodeBlock({ children }: { children?: React.ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  const [label, setLabel] = useState("复制代码");
  return <div className="overflow-hidden rounded-lg bg-slate-900">
    <div className="flex justify-end px-3 pt-2">
      <button type="button" className="text-xs text-cyan-200" onClick={async () => {
        try {
          await navigator.clipboard.writeText(ref.current?.textContent ?? "");
          setLabel("已复制");
        } catch { setLabel("请手动复制"); }
      }}>{label}</button>
    </div>
    <pre ref={ref}>{children}</pre>
  </div>;
}

function isSafeHref(href: string, external: boolean) {
  if (!href) return false;
  if (!external) return href.startsWith("/") && !href.startsWith("//");
  return /^https:\/\//i.test(href);
}

type Conversation = { id: string; title: string; revision: number };
type StoredTurn = { question: string; revision: number; answer: Omit<ChatMessage, "role" | "id" | "content"> & { answer: string } };
const endpoint = "/api/assistant/conversations";

function rememberSelection(id?: string) {
  try {
    if (id !== undefined) sessionStorage.setItem("xiaoli.current", id);
    return sessionStorage.getItem("xiaoli.current");
  } catch {
    return null;
  }
}

async function loadTurns(id: string, signal?: AbortSignal) {
  const response = await fetch(endpoint + "/" + id, { cache: "no-store", signal });
  if (!response.ok) throw new Error("无法读取此对话，请刷新。");
  const turns: StoredTurn[] = await response.json();
  return {
    revision: turns[0].revision,
    messages: turns.flatMap(({ question, answer }, i): ChatMessage[] => [
      { id: "q" + i, role: "user", content: question },
      { ...answer, id: "a" + i, role: "assistant", content: answer.answer },
    ]),
  };
}

export function AssistantConsole() {
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [items, setItems] = useState<Conversation[]>([]);
  const [current, setCurrent] = useState<Conversation | null>(null);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [stage, setStage] = useState("");
  const [draft, setDraft] = useState("");
  useEffect(() => () => controller.current?.abort(), []);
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

  useEffect(() => {
    if (draft) endRef.current?.scrollIntoView({ block: "nearest" });
  }, [draft]);

  useEffect(() => {
    const abort = new AbortController();
    const signal = abort.signal;
    async function restore() {
      const response = await fetch(endpoint, { cache: "no-store", signal });
      if (!response.ok) throw new Error();
      const list: Conversation[] = await response.json();
      setItems(list);
      const last = rememberSelection();
      const recent = last === "" ? null : list.find(item => item.id === last) ?? list[0];
      if (recent) {
        const data = await loadTurns(recent.id, signal);
        setCurrent({ ...recent, revision: data.revision });
        setMessages(data.messages);
      }
    }
    restore().catch(() => {
      if (!signal.aborted) setError("无法恢复历史对话，请刷新重试。");
    }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, []);

  async function manage(action: "select" | "rename" | "delete", item: Conversation | null) {
    if (loading || sending) return;
    setError("");
    setLoading(true);
    try {
      if (item && action !== "select") {
        const title = action === "rename" ? window.prompt("对话名称（最多 80 字）", item.title)?.trim() : null;
        if (action === "rename" && !title) return;
        if (title && title.length > 80) throw new Error("对话名称不能超过 80 字。");
        if (action === "delete" && !window.confirm("永久删除这段对话及全部消息？")) return;
        const response = await fetch(endpoint + "/" + item.id, title ? {
          method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ title }),
        } : { method: "DELETE" });
        if (!response.ok) throw new Error("操作失败，请刷新后重试。");
        if (title) {
          setCurrent({ ...item, title });
          setItems(prev => prev.map(c => c.id === item.id ? { ...c, title } : c));
          return;
        }
        setItems(prev => prev.filter(c => c.id !== item.id));
      }
      const selected = action === "select" ? item : null;
      const data = selected ? await loadTurns(selected.id) : null;
      setCurrent(selected && data ? { ...selected, revision: data.revision } : null);
      setMessages(data?.messages ?? []);
      setInput("");
      rememberSelection(selected?.id ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "加载失败，请重试。");
    } finally {
      setLoading(false);
    }
  }

  async function send(text?: string) {
    const query = (text ?? input).trim();
    if (!query || sending || loading) return;
    setError("");
    seqRef.current += 1;
    const userMessage: ChatMessage = {
      id: `user-${seqRef.current}`,
      role: "user",
      content: query,
    };
    setMessages((prev) => [...prev, userMessage]);
    if (!text) setInput("");
    setStage("正在准备回答…");
    setSending(true);
    const abort = new AbortController();
    controller.current = abort;

    try {
      const response = await fetch("/api/assistant/chat", {
        method: "POST",
        signal: abort.signal,
        headers: { accept: "application/x-ndjson", "content-type": "application/json" },
        body: JSON.stringify({ message: query, conversation: current ? { id: current.id, revision: current.revision } : null }),
      });
      if (response.status === 409) throw new Error("对话已更新或删除，请刷新后重试。");
      if (!response.ok || !response.body) throw new Error(`请求失败（${response.status}）`);
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = "";
      let payload: (Partial<ChatMessage> & { answer: string; conversation: Conversation }) | undefined;
      while (!payload) {
        const chunk = await reader.read();
        if (chunk.done) throw new Error("回答中断，请重试。");
        const lines = (pending + chunk.value).split("\n");
        pending = lines.pop()!;
        for (const line of lines) {
          const event = JSON.parse(line);
          if (event.conflict) throw new Error("对话已更新或删除，请刷新后重试。");
          if (event.status) setStage(event.status);
          if (event.token) {
            const token = event.token;
            setDraft((prev) => prev + token);
          }
          if (event.result) payload = event.result;
        }
      }
      const result = payload;
      const saved = result.conversation;
      setCurrent(saved);
      setItems(prev => [saved, ...prev.filter(c => c.id !== saved.id)]);
      rememberSelection(saved.id);
      seqRef.current += 1;
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${seqRef.current}`,
          role: "assistant",
          content: result.answer!,
          mode: result.mode,
          model: result.model,
          notice: result.notice,
          sources: Array.isArray(result.sources) ? result.sources : [],
        },
      ]);
    } catch (cause) {
      setMessages((prev) => prev.filter((item) => item.id !== userMessage.id));
      setInput(query);
      if (abort.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : "小砺暂时无法响应，请稍后重试。");
    } finally {
      setDraft("");
      setSending(false);
    }
  }

  const activeSources = [
    capabilities?.sources.find((s) => s.id === "yuque")?.status === "available" ? "语雀知识库" : null,
    capabilities?.sources.find((s) => s.id === "equipment")?.status === "available" ? "设备台账" : null,
    capabilities?.model?.configured ? "DeepSeek" : null,
  ].filter(Boolean);

  return (
    <div className="mx-auto flex h-[calc(100dvh-7.5rem)] min-h-[520px] max-w-4xl flex-col">
      <header className="flex shrink-0 items-center justify-between gap-4 pb-4">
        <div className="flex items-center gap-3">
          <Avatar size={44} />
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-950">小砺智能体</h1>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
              <span className="inline-block size-2 rounded-full bg-emerald-500" />
              <span>
                {activeSources.length ? `已连接 ${activeSources.join(" · ")}` : "只读检索模式"}
              </span>
            </div>
          </div>
        </div>
        <button type="button" disabled={sending || loading} onClick={() => void manage("select", null)}
          className="shrink-0 rounded-xl bg-cyan-700 px-3 py-2 text-sm text-white disabled:opacity-50">新对话</button>
      </header>
      <fieldset disabled={loading || sending} className="flex min-w-0 items-center gap-3 border-b border-slate-200 pb-3 text-sm text-slate-600 disabled:opacity-60">
        <select aria-label="历史对话" value={current?.id ?? ""} className="min-w-0 flex-1 truncate rounded-lg border border-slate-200 bg-white p-2"
          onChange={event => void manage("select", items.find(c => c.id === event.target.value) ?? null)}>
          <option value="">{loading ? "正在加载…" : "新对话"}</option>
          {items.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
        {current && <>
          <button type="button" onClick={() => void manage("rename", current)}>重命名</button>
          <button type="button" className="text-red-700" onClick={() => void manage("delete", current)}>删除</button>
        </>}
      </fieldset>
      {error && <p role="alert" className="py-2 text-sm text-red-700">{error}</p>}

      <section className="min-h-0 flex-1 overflow-y-auto px-1 py-4">
        {!messages.length ? (
          <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center text-center">
            <Image src="/brand/xiaoli/welcome.webp" alt="挥手的小砺" width={112} height={112} unoptimized className="size-24 shrink-0 sm:size-28" />
            <h2 className="mt-4 text-xl font-semibold text-slate-950">你好，我是小砺</h2>
            <p className="mt-1.5 text-sm text-slate-500">
              可以问我设备放在哪、教程怎么找，或了解课题组的研究方向和成员。
            </p>
            <div className="mt-7 grid w-full gap-3 text-left sm:grid-cols-2">
              {QUICK_PROMPTS.map((item) => (
                <button
                  className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm transition hover:border-cyan-500/70 focus-visible:ring-2 focus-visible:ring-cyan-200"
                  disabled={sending || loading}
                  key={item.title}
                  onClick={() => void send(item.title)}
                  type="button"
                >
                  <p className="text-sm font-medium text-slate-900">{item.title}</p>
                  <p className="mt-1 text-xs text-slate-500">{item.desc}</p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5 pb-4">
            {messages.map((message) =>
              message.role === "user" ? (
                <div className="flex justify-end" key={message.id}>
                  <div className="max-w-[82%] rounded-2xl rounded-br-md bg-slate-900 px-4 py-3 text-sm leading-6 text-white shadow-sm sm:max-w-[75%]">
                    <div className="whitespace-pre-wrap break-words">{message.content}</div>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-3" key={message.id}>
                  <Avatar size={32} />
                  <div className="min-w-0 max-w-[88%] flex-1 space-y-2.5 sm:max-w-[82%]">
                    <div className="rounded-2xl rounded-tl-md border border-slate-200/90 bg-white px-4 py-3.5 text-sm leading-6 text-slate-800 shadow-sm">
                      <div className="space-y-2 overflow-x-auto break-words [&_pre]:overflow-auto [&_pre]:rounded-lg [&_pre]:bg-slate-900 [&_pre]:p-3 [&_pre]:text-slate-100 [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-5 [&_ol]:pl-5 [&_td]:border [&_th]:border [&_td]:p-2 [&_th]:p-2 [&_h2]:font-bold [&_h3]:font-bold">
                        <Markdown skipHtml remarkPlugins={[remarkGfm]} components={{
                          img: () => null,
                          pre: CodeBlock,
                          a: ({ href, children }) => {
                            const source = message.sources?.find((item) => item.href === href);
                            return source && isSafeHref(source.href, source.external)
                              ? <a className="font-medium text-cyan-700 underline" href={source.href} target="_blank" rel="noopener noreferrer">{children}</a>
                              : <>{children}</>;
                          },
                        }}>{message.content.replace(/(`{3}[\s\S]*?`{3}|`[^`]*`)|\[(\d+)\](?!\()/g, (match, code, n) => {
                          const source = message.sources?.[Number(n) - 1];
                          return !code && source && isSafeHref(source.href, source.external)
                            ? `[【${n}】](<${source.href}>)` : match;
                        })}</Markdown>
                      </div>
                      {message.notice ? (
                        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                          {message.notice}
                        </p>
                      ) : null}
                    </div>
                    {message.sources && message.sources.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {message.sources.map((source, index) => {
                          const safe = isSafeHref(source.href, source.external);
                          const pill = (
                            <>
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">
                                {index + 1} · {kindLabels[source.kind]}
                              </span>
                              <span className="max-w-[14rem] truncate text-xs font-medium text-slate-800">
                                {source.title}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {source.external ? "↗" : "→"}
                              </span>
                            </>
                          );
                          const cls =
                            "inline-flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-2.5 py-1.5 shadow-sm transition hover:border-cyan-500/80";
                          if (!safe) {
                            return (
                              <span className={cls} key={source.id}>
                                {pill}
                              </span>
                            );
                          }
                          return source.external ? (
                            <a
                              className={cls}
                              href={source.href}
                              key={source.id}
                              rel="noopener noreferrer"
                              target="_blank"
                            >
                              {pill}
                            </a>
                          ) : (
                            <Link className={cls} href={source.href} key={source.id}>
                              {pill}
                            </Link>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                </div>
              ),
            )}

            {sending ? (
              <div className="flex items-start gap-3">
                <Avatar size={32} />
                <div className="rounded-2xl rounded-tl-md border border-slate-200/90 bg-white px-4 py-3 text-sm text-slate-500 shadow-sm">
                  {draft ? <div className="whitespace-pre-wrap break-words text-slate-800">{draft}</div> : <span className="inline-flex items-center gap-1.5">
                    <span className="size-1.5 animate-pulse rounded-full bg-cyan-600" />
                    <span className="size-1.5 animate-pulse rounded-full bg-cyan-600 [animation-delay:150ms]" />
                    <span className="size-1.5 animate-pulse rounded-full bg-cyan-600 [animation-delay:300ms]" />
                    <span className="ml-1.5 text-xs">{stage}</span>
                  </span>}
                </div>
              </div>
            ) : null}

            <div ref={endRef} />
          </div>
        )}
      </section>

      <form
        className="mt-2 shrink-0 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-sm transition focus-within:border-cyan-600 focus-within:ring-2 focus-within:ring-cyan-100"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <textarea
          aria-label="向小砺提问"
          className="max-h-36 w-full resize-none bg-transparent px-1 text-sm leading-6 text-slate-950 outline-none placeholder:text-slate-400"
          disabled={sending || loading}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (!event.nativeEvent.isComposing && event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void send();
            }
          }}
          placeholder="问小砺一个问题…（Enter 发送，Shift+Enter 换行）"
          maxLength={2000}
          rows={2}
          value={input}
        />
        <div className="mt-2 flex items-center justify-between gap-2 pt-1">
          <span className="px-1 text-xs text-slate-400">对话自动保存至个人账号 · 业务只读</span>
          {sending ? <button type="button" className="rounded-xl border px-4 py-2 text-sm" onClick={() => controller.current?.abort()}>停止生成</button> : <button
            className="inline-flex items-center justify-center rounded-xl bg-cyan-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            disabled={loading || sending || !input.trim()}
            type="submit"
          >
            发送
          </button>}
        </div>
      </form>
    </div>
  );
}
