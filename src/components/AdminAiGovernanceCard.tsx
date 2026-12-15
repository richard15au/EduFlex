"use client";

import { useEffect, useState } from "react";

interface AiStatusData {
  configured: boolean;
  chatModel: string;
  embeddingModel: string;
  chunkCount: number;
  totalAiRequests: number;
}

export default function AdminAiGovernanceCard({
  onToast,
}: {
  onToast?: (msg: string) => void;
}) {
  const [status, setStatus] = useState<AiStatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [reindexing, setReindexing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadStatus = async () => {
    try {
      const res = await fetch("/api/ai/reindex");
      if (!res.ok) return;
      const data = (await res.json()) as AiStatusData;
      setStatus(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const handleReindex = async () => {
    if (reindexing) return;
    setReindexing(true);
    setMessage(null);
    try {
      const res = await fetch("/api/ai/reindex", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        courses?: number;
        materials?: number;
        assignments?: number;
        announcements?: number;
        totalChunks?: number;
        error?: string;
      };
      if (!res.ok || !data.success) {
        const errText = data.error || "Failed to re-index knowledge base.";
        setMessage(errText);
        onToast?.(errText);
      } else {
        const okText = `Indexed ${data.totalChunks ?? 0} chunks (${data.courses ?? 0} courses, ${data.materials ?? 0} materials, ${data.assignments ?? 0} assessments, ${data.announcements ?? 0} announcements).`;
        setMessage(okText);
        onToast?.(okText);
        await loadStatus();
      }
    } catch {
      setMessage("Network error while re-indexing knowledge base.");
    } finally {
      setReindexing(false);
    }
  };

  return (
    <div className="mt-6 bg-white rounded-2xl border border-gray-100 shadow-sm p-6 max-w-4xl">
      <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
        <div>
          <h2 className="text-base font-bold text-gray-900">EduFlex AI &amp; Knowledge Base Monitor</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Live vector search index status, AI usage telemetry, and one-click course knowledge sync.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleReindex()}
          disabled={reindexing || (status !== null && !status.configured)}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
          style={{ background: "#1a3a9e" }}
        >
          {reindexing ? "Re-indexing..." : "Re-index Knowledge Base"}
        </button>
      </div>

      {message && (
        <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-medium text-blue-900">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-100">
          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">AI Service Status</p>
          <p className="text-sm font-bold text-gray-900 mt-1">
            {loading ? "Checking..." : status?.configured ? "Active & Connected" : "API Key Missing"}
          </p>
          <p className="text-xs text-gray-600 mt-0.5 truncate">
            {status ? `${status.chatModel}` : "Loading model..."}
          </p>
        </div>

        <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-100">
          <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Indexed Knowledge Chunks</p>
          <p className="text-sm font-bold text-gray-900 mt-1">
            {loading ? "Checking..." : `${status?.chunkCount ?? 0} chunks`}
          </p>
          <p className="text-xs text-gray-600 mt-0.5 truncate">
            {status ? `Embeddings: ${status.embeddingModel}` : "pgvector HNSW index"}
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">Total AI Requests</p>
          <p className="text-sm font-bold text-gray-900 mt-1">
            {loading ? "Checking..." : `${status?.totalAiRequests ?? 0} requests`}
          </p>
          <p className="text-xs text-gray-600 mt-0.5">
            Across Student, Instructor &amp; Admin portals
          </p>
        </div>
      </div>
    </div>
  );
}
