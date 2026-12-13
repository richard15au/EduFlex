"use client";

import { useState } from "react";
import type { LiveInstructorCourseOption } from "@/src/actions/instructor";

interface StudyMaterialDraft {
  title: string;
  summary: string;
  tags: string[];
  studyGuide: string;
}

export default function AiStudyGuideModal({
  courses,
  defaultCourse,
  onClose,
  onSaved,
}: {
  courses: LiveInstructorCourseOption[];
  defaultCourse: string;
  onClose: () => void;
  onSaved: (info: { title: string; courseCode: string; chunksIndexed: number }) => void;
}) {
  const [courseCode, setCourseCode] = useState(defaultCourse || courses[0]?.code || "ICT302");
  const [weekLabel, setWeekLabel] = useState("Week 5");
  const [topic, setTopic] = useState("");
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<StudyMaterialDraft | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || generating) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/generate-material", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseCode, weekLabel, topic: topic.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        draft?: StudyMaterialDraft;
        error?: string;
      };
      if (!res.ok || !data.success || !data.draft) {
        setError(data.error || "Unable to generate study guide.");
      } else {
        setDraft(data.draft);
      }
    } catch {
      setError("Network error while generating study guide.");
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!draft || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/generate-material", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseCode, weekLabel, save: true, draft }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        chunksIndexed?: number;
        error?: string;
      };
      if (!res.ok || !data.success) {
        setError(data.error || "Failed to save study material.");
        setSaving(false);
        return;
      }
      onSaved({ title: draft.title, courseCode, chunksIndexed: data.chunksIndexed ?? 0 });
    } catch {
      setError("Network error while saving study material.");
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-700">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              AI Study Guide Generator
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Create structured study notes, save to Learning Materials, and auto-index for Student AI search.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleGenerate} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Course
                </label>
                <select
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  {courses.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Week
                </label>
                <select
                  value={weekLabel}
                  onChange={(e) => setWeekLabel(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  {Array.from({ length: 12 }, (_, i) => `Week ${i + 1}`).map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Topic
              </label>
              <input
                type="text"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. REST vs Server Actions and Neon PostgreSQL indexing"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#1a3a9e] focus:outline-none dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={generating || !topic.trim()}
                className="rounded-xl bg-[#1a3a9e] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#142d7c] disabled:opacity-50 cursor-pointer"
              >
                {generating ? "Generating study guide..." : draft ? "Regenerate Draft" : "Generate Study Guide"}
              </button>
            </div>
          </form>

          {draft && (
            <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Title (editable)
                </label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {draft.tags.map((t) => (
                  <span key={t} className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                    {t}
                  </span>
                ))}
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Study Guide Content (editable)
                </label>
                <textarea
                  rows={10}
                  value={draft.studyGuide}
                  onChange={(e) => setDraft({ ...draft, studyGuide: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-6 py-3.5 dark:border-slate-700">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          {draft && (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {saving ? "Saving & Indexing..." : "Save to Materials & Index"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
