"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { downloadMaterialDocx } from "@/src/lib/export-docx";

type PortalKind = "student" | "instructor" | "admin";

const PORTAL_META: Record<
  PortalKind,
  { title: string; subtitle: string; prompts: string[] }
> = {
  student: {
    title: "EduFlex Study Assistant",
    subtitle: "Courses, deadlines & grades",
    prompts: [
      "What are my upcoming deadlines?",
      "Show my latest grades and feedback",
      "Search my courses for project requirements",
    ],
  },
  instructor: {
    title: "Instructor AI Co-Pilot",
    subtitle: "Course insights, quiz drafts & study guides",
    prompts: [
      "Show performance insights for my courses",
      "Draft a 5-question quiz for my active course",
      "Create a concise study guide for my students",
    ],
  },
  admin: {
    title: "Admin AI Assistant",
    subtitle: "Platform metrics, approvals & search",
    prompts: [
      "Show live platform analytics",
      "List pending approval requests",
      "Draft a scheduled maintenance announcement",
    ],
  },
};

export default function AiChatWidget({ portal }: { portal: PortalKind }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [reindexing, setReindexing] = useState(false);
  const [reindexNotice, setReindexNotice] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/ai/chat",
        body: { portal },
      }),
    [portal]
  );

  const { messages, sendMessage, status, error, stop, setMessages } = useChat({
    id: `eduflex-ai-${portal}`,
    transport,
  });

  const isBusy = status === "submitted" || status === "streaming";
  const meta = PORTAL_META[portal];

  useEffect(() => {
    if (!open || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, open, status]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const text = input.trim();
    if (!text || isBusy) return;
    setInput("");
    await sendMessage({ text });
  };

  const handlePromptClick = async (prompt: string) => {
    if (isBusy) return;
    await sendMessage({ text: prompt });
  };

  const handleReindex = async () => {
    if (reindexing) return;
    setReindexing(true);
    setReindexNotice(null);
    try {
      const res = await fetch("/api/ai/reindex", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        totalChunks?: number;
        error?: string;
      };
      if (!res.ok || !data.success) {
        setReindexNotice(data.error || "Re-index failed.");
      } else {
        setReindexNotice(`Indexed ${data.totalChunks ?? 0} chunks into Neon pgvector.`);
      }
    } catch {
      setReindexNotice("Network error while re-indexing.");
    } finally {
      setReindexing(false);
    }
  };

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-50 flex flex-col items-end">
      {open && (
        <section
          aria-label={meta.title}
          className="mb-3 flex h-[min(34rem,calc(100dvh-5.5rem))] w-[min(25rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          {/* Header */}
          <header className="flex items-center justify-between gap-2 bg-[#1a3a9e] px-4 py-3 text-white">
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold">{meta.title}</h2>
              <p className="truncate text-xs text-blue-100">{meta.subtitle}</p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {portal === "admin" && (
                <button
                  type="button"
                  onClick={handleReindex}
                  disabled={reindexing}
                  title="Sync EduFlex content into Neon pgvector"
                  className="rounded-md bg-white/15 px-2 py-1 text-xs font-medium text-white transition hover:bg-white/25 disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  {reindexing ? "Indexing..." : "Re-index"}
                </button>
              )}
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  aria-label="Clear chat"
                  title="Clear chat"
                  className="rounded-md px-2 py-1 text-xs text-blue-100 transition hover:bg-white/15 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close AI assistant"
                className="rounded-md p-1 text-blue-100 transition hover:bg-white/15 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          </header>

          {reindexNotice && (
            <div className="border-b border-slate-200 bg-blue-50 px-4 py-2 text-xs text-blue-900 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-200">
              {reindexNotice}
            </div>
          )}

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <p className="text-slate-600 dark:text-slate-300">
                  Ask anything about your EduFlex {portal} portal. Try one of these:
                </p>
                <div className="flex flex-col gap-2">
                  {meta.prompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void handlePromptClick(prompt)}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message) => {
                const isUser = message.role === "user";
                const textParts = message.parts.filter((p) => p.type === "text");
                const toolParts = message.parts.filter(
                  (p) => p.type.startsWith("tool-") || p.type === "dynamic-tool"
                );
                return (
                  <div
                    key={message.id}
                    className={`flex flex-col gap-1 ${isUser ? "items-end" : "items-start"}`}
                  >
                    {!isUser && toolParts.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {toolParts.map((part, idx) => {
                          const label =
                            part.type === "dynamic-tool"
                              ? part.toolName
                              : part.type.replace(/^tool-/, "");
                          return (
                            <span
                              key={`${message.id}-tool-${idx}`}
                              className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            >
                              Used {label}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {textParts.length > 0 && (
                      <div
                        className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                          isUser
                            ? "whitespace-pre-wrap bg-[#1a3a9e] text-white"
                            : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100"
                        }`}
                      >
                        {isUser ? (
                          textParts.map((part, idx) => (
                            <span key={`${message.id}-text-${idx}`}>{part.text}</span>
                          ))
                        ) : (
                          <div className="space-y-2 break-words [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 [&_li]:my-0.5 [&_code]:rounded [&_code]:bg-slate-200/80 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-xs dark:[&_code]:bg-slate-700 [&_table]:w-full [&_table]:text-xs [&_th]:border-b [&_th]:border-slate-300 [&_th]:px-1.5 [&_th]:py-1 [&_th]:text-left [&_td]:border-b [&_td]:border-slate-200 [&_td]:px-1.5 [&_td]:py-1 dark:[&_th]:border-slate-600 dark:[&_td]:border-slate-700">
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm]}
                              components={{
                                a: ({ href, children }) => {
                                  const safeHref = href || "#";
                                  const isInternalHash = safeHref.startsWith("#tab=");
                                  const isSafeExternal =
                                    safeHref.startsWith("https://") || safeHref.startsWith("http://");
                                  if (isInternalHash) {
                                    return (
                                      <a
                                        href={safeHref}
                                        onClick={(e) => {
                                          e.preventDefault();
                                          window.location.hash = safeHref;
                                        }}
                                        className="font-semibold text-[#1a3a9e] underline decoration-blue-400 underline-offset-2 hover:text-[#142d7c] dark:text-blue-300 dark:hover:text-blue-200 cursor-pointer"
                                      >
                                        {children} →
                                      </a>
                                    );
                                  }
                                  if (isSafeExternal) {
                                    return (
                                      <a
                                        href={safeHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="font-semibold text-[#1a3a9e] underline underline-offset-2 hover:text-[#142d7c] dark:text-blue-300"
                                      >
                                        {children}
                                      </a>
                                    );
                                  }
                                  return <span>{children}</span>;
                                },
                              }}
                            >
                              {textParts.map((part) => part.text).join("\n\n")}
                            </ReactMarkdown>
                          </div>
                        )}
                      </div>
                    )}
                    {!isUser && textParts.length > 0 && !isBusy && (
                      <div className="flex items-center gap-2 pl-1">
                        <button
                          type="button"
                          onClick={() => {
                            const fullText = textParts.map((p) => p.text).join("\n\n");
                            void downloadMaterialDocx({
                              title: `EduFlex AI ${portal.charAt(0).toUpperCase() + portal.slice(1)} Report`,
                              course: "EduFlex",
                              courseName: `${portal.charAt(0).toUpperCase() + portal.slice(1)} Portal`,
                              date: new Date().toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }),
                              description: fullText,
                            });
                          }}
                          className="text-[11px] font-medium text-slate-500 hover:text-[#1a3a9e] dark:text-slate-400 dark:hover:text-blue-300 cursor-pointer"
                        >
                          Download .docx
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {isBusy && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#1a3a9e]" />
                <span>Thinking with EduFlex data...</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
              >
                {error.message || "Something went wrong. Please try again."}
              </div>
            )}
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900"
          >
            <label htmlFor={`ai-input-${portal}`} className="sr-only">
              Ask EduFlex AI
            </label>
            <input
              id={`ai-input-${portal}`}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask EduFlex AI..."
              disabled={isBusy}
              className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-[#1a3a9e] focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
            />
            {isBusy ? (
              <button
                type="button"
                onClick={() => void stop()}
                className="rounded-xl bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-100 cursor-pointer"
              >
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="rounded-xl bg-[#1a3a9e] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#142d7c] disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                Send
              </button>
            )}
          </form>
        </section>
      )}

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? "Close EduFlex AI" : "Open EduFlex AI"}
        aria-expanded={open}
        className="flex h-12 items-center gap-2 rounded-full bg-[#1a3a9e] px-4 text-sm font-semibold text-white shadow-lg transition hover:bg-[#142d7c] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
      >
        <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        <span>EduFlex AI</span>
      </button>
    </div>
  );
}
