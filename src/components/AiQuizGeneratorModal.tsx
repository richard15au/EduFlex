"use client";

import { useEffect, useMemo, useState } from "react";
import {
  createInstructorQuizAction,
  getStaffMaterialsAction,
  type GeneratedQuizQuestionInput,
  type LiveInstructorCourseOption,
  type LiveInstructorQuiz,
} from "@/src/actions/instructor";

interface QuizDraft {
  title: string;
  description: string;
  timeLimitMins: number;
  questions: GeneratedQuizQuestionInput[];
}

interface SelectableMaterial {
  id: string;
  title: string;
  courseCode: string;
  week?: number | null;
}

export default function AiQuizGeneratorModal({
  courses,
  defaultCourse,
  onClose,
  onSaved,
}: {
  courses: LiveInstructorCourseOption[];
  defaultCourse: string;
  onClose: () => void;
  onSaved: (quiz: LiveInstructorQuiz) => void;
}) {
  const [courseCode, setCourseCode] = useState(defaultCourse || courses[0]?.code || "ICT302");
  const [topic, setTopic] = useState("");
  const [questionCountInput, setQuestionCountInput] = useState("5");
  const [difficulty, setDifficulty] = useState("Intermediate");
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });

  const [allMaterials, setAllMaterials] = useState<SelectableMaterial[]>([]);
  const [loadingMaterials, setLoadingMaterials] = useState(true);
  const [selectedMaterialIds, setSelectedMaterialIds] = useState<Set<string>>(new Set());
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<QuizDraft | null>(null);

  useEffect(() => {
    let mounted = true;
    getStaffMaterialsAction().then((res) => {
      if (!mounted) return;
      if (res.success && res.materials) {
        setAllMaterials(
          res.materials.map((m) => ({
            id: m.id,
            title: m.title,
            courseCode: m.courseCode,
            week: m.week,
          }))
        );
      }
      setLoadingMaterials(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const courseMaterials = useMemo(
    () => allMaterials.filter((m) => m.courseCode.toUpperCase() === courseCode.toUpperCase()),
    [allMaterials, courseCode]
  );

  // Clear selections when switching courses
  useEffect(() => {
    setSelectedMaterialIds(new Set());
  }, [courseCode]);

  const toggleMaterial = (id: string) => {
    setSelectedMaterialIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllMaterials = () => {
    setSelectedMaterialIds(new Set(courseMaterials.map((m) => m.id)));
  };

  const clearSelectedMaterials = () => {
    setSelectedMaterialIds(new Set());
  };

  const parsedQuestionCount = parseInt(questionCountInput, 10);
  const canGenerate =
    !generating &&
    !Number.isNaN(parsedQuestionCount) &&
    parsedQuestionCount >= 1 &&
    (topic.trim().length > 0 || selectedMaterialIds.size > 0 || uploadedFile !== null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canGenerate) return;
    setGenerating(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("courseCode", courseCode);
      formData.append("topic", topic.trim());
      formData.append("questionCount", String(parsedQuestionCount));
      formData.append("difficulty", difficulty);
      formData.append("materialIds", JSON.stringify([...selectedMaterialIds]));
      if (uploadedFile) {
        formData.append("file", uploadedFile);
      }

      const res = await fetch("/api/ai/generate-quiz", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        draft?: QuizDraft;
        error?: string;
      };
      if (!res.ok || !data.success || !data.draft) {
        setError(data.error || "Unable to generate quiz draft.");
      } else {
        setDraft(data.draft);
      }
    } catch {
      setError("Network error while generating quiz.");
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!draft || saving) return;
    setSaving(true);
    setError(null);
    const res = await createInstructorQuizAction({
      courseCode,
      title: draft.title,
      description: draft.description,
      dueDate,
      status: "Active",
      timeLimitMins: draft.timeLimitMins,
      questions: draft.questions,
    });
    setSaving(false);
    if (!res.success || !res.quiz) {
      setError(res.error || "Failed to save quiz.");
      return;
    }
    onSaved(res.quiz);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-700">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              AI Quiz Generator
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Generate multiple-choice questions from your course materials, uploaded files, or a custom topic.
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
              <div>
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
                  How many questions?
                </label>
                <input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  placeholder="e.g. 10"
                  value={questionCountInput}
                  onChange={(e) => setQuestionCountInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1a3a9e] focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Difficulty
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="Foundational">Foundational</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>
              </div>
            </div>

            {/* Select existing Learning Materials */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-800/40">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Include Course Learning Materials ({selectedMaterialIds.size}/{courseMaterials.length})
                </span>
                {courseMaterials.length > 0 && (
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={selectAllMaterials}
                      className="font-semibold text-[#1a3a9e] hover:underline dark:text-blue-300 cursor-pointer"
                    >
                      Select all
                    </button>
                    {selectedMaterialIds.size > 0 && (
                      <button
                        type="button"
                        onClick={clearSelectedMaterials}
                        className="text-slate-500 hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}
              </div>

              {loadingMaterials ? (
                <p className="text-xs text-slate-500">Loading course materials...</p>
              ) : courseMaterials.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No published learning materials found for {courseCode}. Upload a file or enter a topic below.
                </p>
              ) : (
                <div className="max-h-32 space-y-1.5 overflow-y-auto pr-1">
                  {courseMaterials.map((m) => (
                    <label
                      key={m.id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs text-slate-700 hover:bg-white dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <input
                        type="checkbox"
                        checked={selectedMaterialIds.has(m.id)}
                        onChange={() => toggleMaterial(m.id)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-[#1a3a9e] focus:ring-[#1a3a9e]"
                      />
                      <span className="truncate font-medium">{m.title}</span>
                      {m.week ? (
                        <span className="ml-auto shrink-0 rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                          Week {m.week}
                        </span>
                      ) : null}
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Optional file upload (PDF / TXT / MD) */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Or Upload Study File (PDF, TXT, MD — max 8 MB)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  accept=".pdf,.txt,.md,.csv,application/pdf,text/plain,text/markdown"
                  onChange={(e) => setUploadedFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#1a3a9e] hover:file:bg-blue-100 dark:text-slate-300"
                />
                {uploadedFile && (
                  <button
                    type="button"
                    onClick={() => setUploadedFile(null)}
                    className="shrink-0 text-xs text-red-600 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Topic / Focus {selectedMaterialIds.size > 0 || uploadedFile ? "(optional)" : ""}
                </label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="e.g. Serverless Architecture, RBAC, or leave blank to use selected materials"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#1a3a9e] focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Due Date
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!canGenerate}
                className="rounded-xl bg-[#1a3a9e] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#142d7c] disabled:opacity-50 cursor-pointer"
              >
                {generating ? "Generating quiz..." : draft ? "Regenerate Draft" : "Generate Quiz Draft"}
              </button>
            </div>
          </form>

          {draft && (
            <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-700">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Quiz Title (editable)
                </label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-800"
                />
                <p className="mt-1 text-xs text-slate-500">{draft.description}</p>
              </div>

              <div className="space-y-3">
                {draft.questions.map((q, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-800/60"
                  >
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Q{idx + 1}. {q.prompt}
                    </p>
                    <ul className="mt-2 space-y-1 text-xs">
                      {q.options.map((opt, optIdx) => (
                        <li
                          key={optIdx}
                          className={`rounded-lg px-2.5 py-1.5 ${
                            optIdx === q.correctIndex
                              ? "bg-emerald-100 font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : "text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {String.fromCharCode(65 + optIdx)}. {opt}
                          {optIdx === q.correctIndex ? " ✓" : ""}
                        </li>
                      ))}
                    </ul>
                    {q.explanation && (
                      <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                        Explanation: {q.explanation}
                      </p>
                    )}
                  </div>
                ))}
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
              {saving ? "Saving Quiz..." : `Save Quiz (${draft.questions.length} Questions)`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
