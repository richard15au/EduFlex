"use client";

import { useEffect, useState } from "react";
import {
  createInstructorQuizAction,
  getInstructorQuizDetailAction,
  updateInstructorQuizAction,
  type GeneratedQuizQuestionInput,
  type LiveInstructorCourseOption,
  type LiveInstructorQuiz,
} from "@/src/actions/instructor";

function createBlankQuestion(): GeneratedQuizQuestionInput {
  return {
    prompt: "",
    options: ["", "", "", ""],
    correctIndex: 0,
    explanation: "",
    points: 1,
  };
}

export default function ManualQuizBuilderModal({
  courses,
  defaultCourse,
  editQuizId,
  onClose,
  onSaved,
}: {
  courses: LiveInstructorCourseOption[];
  defaultCourse: string;
  editQuizId?: string;
  onClose: () => void;
  onSaved: (quiz: LiveInstructorQuiz) => void;
}) {
  const isEditing = Boolean(editQuizId);
  const [loadingExisting, setLoadingExisting] = useState(isEditing);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [courseCode, setCourseCode] = useState(defaultCourse || courses[0]?.code || "ICT302");
  const [status, setStatus] = useState<"Active" | "Upcoming" | "Completed">("Active");
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [timeLimitMins, setTimeLimitMins] = useState(30);
  const [weightPct, setWeightPct] = useState(5);
  const [questions, setQuestions] = useState<GeneratedQuizQuestionInput[]>([
    createBlankQuestion(),
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!editQuizId) return;
    let mounted = true;
    setLoadingExisting(true);
    getInstructorQuizDetailAction(editQuizId).then((res) => {
      if (!mounted) return;
      if (!res.success || !res.quiz) {
        setError(res.error || "Unable to load quiz details.");
      } else {
        setTitle(res.quiz.title);
        setDescription(res.quiz.description);
        setCourseCode(res.quiz.courseCode);
        setDueDate(res.quiz.dueDateIso);
        setStatus(res.quiz.status);
        setTimeLimitMins(res.quiz.timeLimitMins);
        setWeightPct(res.quiz.weightPct);
        setQuestions(
          res.quiz.questions.length > 0 ? res.quiz.questions : [createBlankQuestion()]
        );
      }
      setLoadingExisting(false);
    });
    return () => {
      mounted = false;
    };
  }, [editQuizId]);

  const updateQuestion = (index: number, patch: Partial<GeneratedQuizQuestionInput>) => {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === index ? { ...q, ...patch } : q))
    );
  };

  const updateOption = (qIndex: number, optIndex: number, value: string) => {
    setQuestions((prev) =>
      prev.map((q, idx) => {
        if (idx !== qIndex) return q;
        const nextOptions = [...q.options];
        nextOptions[optIndex] = value;
        return { ...q, options: nextOptions };
      })
    );
  };

  const addQuestion = () => {
    setQuestions((prev) => [...prev, createBlankQuestion()]);
  };

  const removeQuestion = (index: number) => {
    setQuestions((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;

    const validQuestions: GeneratedQuizQuestionInput[] = [];
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const cleanedOpts = q.options.map((o) => o.trim());
      if (!q.prompt.trim()) {
        setError(`Question ${i + 1} needs a prompt.`);
        return;
      }
      if (cleanedOpts.some((o) => !o)) {
        setError(`Question ${i + 1} needs all 4 answer options filled in.`);
        return;
      }
      validQuestions.push({
        prompt: q.prompt.trim(),
        options: cleanedOpts,
        correctIndex: q.correctIndex,
        explanation: q.explanation?.trim() || undefined,
        points: Math.max(1, Number(q.points) || 1),
      });
    }

    setSaving(true);
    setError(null);
    const res = editQuizId
      ? await updateInstructorQuizAction({
          id: editQuizId,
          courseCode,
          title: title.trim(),
          description: description.trim(),
          dueDate,
          status,
          timeLimitMins: Math.max(5, Number(timeLimitMins) || 30),
          weightPct: Math.max(0, Number(weightPct) || 5),
          questions: validQuestions,
        })
      : await createInstructorQuizAction({
          courseCode,
          title: title.trim(),
          description: description.trim() || undefined,
          dueDate,
          status,
          timeLimitMins: Math.max(5, Number(timeLimitMins) || 30),
          weightPct: Math.max(0, Number(weightPct) || 5),
          questions: validQuestions,
        });
    setSaving(false);

    if (!res.success || !res.quiz) {
      setError(res.error || "Failed to save quiz.");
      return;
    }
    onSaved(res.quiz);
  };

  const totalPoints = questions.reduce((sum, q) => sum + (Number(q.points) || 1), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-700">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {isEditing ? "Edit Quiz" : "Create New Quiz"}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEditing
                ? "Update quiz settings, questions, options, and correct answers."
                : "Configure quiz settings and add multiple-choice questions for your students."}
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

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {loadingExisting ? (
            <p className="py-8 text-center text-sm text-slate-500">Loading quiz questions...</p>
          ) : (
            <>
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          {/* Quiz Details */}
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Quiz Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Week 5 Knowledge Check: Serverless Architecture"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#1a3a9e] focus:outline-none dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Description / Instructions (optional)
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Briefly describe what topics this quiz covers and any student instructions..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#1a3a9e] focus:outline-none dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                  Due Date
                </label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Time Limit (mins)
                </label>
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={timeLimitMins}
                  onChange={(e) => setTimeLimitMins(parseInt(e.target.value, 10) || 30)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Weight (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={weightPct}
                  onChange={(e) => setWeightPct(parseFloat(e.target.value) || 0)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as "Active" | "Upcoming" | "Completed")}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="Active">Active (Published)</option>
                  <option value="Upcoming">Upcoming</option>
                  <option value="Completed">Completed (Closed)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Questions Builder */}
          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Questions ({questions.length}) · {totalPoints} pts total
                </h4>
                <p className="text-xs text-slate-500">
                  Select the radio button next to the correct answer for each question.
                </p>
              </div>
              <button
                type="button"
                onClick={addQuestion}
                className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#1a3a9e] hover:bg-blue-100 cursor-pointer"
              >
                + Add Question
              </button>
            </div>

            {questions.map((q, qIdx) => (
              <div
                key={qIdx}
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Question {qIdx + 1}
                  </span>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <span>Points:</span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={q.points ?? 1}
                        onChange={(e) =>
                          updateQuestion(qIdx, { points: parseInt(e.target.value, 10) || 1 })
                        }
                        className="w-14 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-600 dark:bg-slate-800"
                      />
                    </label>
                    {questions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeQuestion(qIdx)}
                        className="text-xs font-medium text-red-600 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                <input
                  type="text"
                  required
                  value={q.prompt}
                  onChange={(e) => updateQuestion(qIdx, { prompt: e.target.value })}
                  placeholder="Enter the question prompt..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1a3a9e] focus:outline-none dark:border-slate-600 dark:bg-slate-800"
                />

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {q.options.map((opt, optIdx) => (
                    <div
                      key={optIdx}
                      className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 ${
                        q.correctIndex === optIdx
                          ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-700 dark:bg-emerald-950/30"
                          : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800"
                      }`}
                    >
                      <input
                        type="radio"
                        name={`correct-${qIdx}`}
                        checked={q.correctIndex === optIdx}
                        onChange={() => updateQuestion(qIdx, { correctIndex: optIdx })}
                        aria-label={`Mark option ${String.fromCharCode(65 + optIdx)} as correct`}
                        className="h-3.5 w-3.5 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <span className="text-xs font-bold text-slate-500">
                        {String.fromCharCode(65 + optIdx)}.
                      </span>
                      <input
                        type="text"
                        required
                        value={opt}
                        onChange={(e) => updateOption(qIdx, optIdx, e.target.value)}
                        placeholder={`Option ${String.fromCharCode(65 + optIdx)}`}
                        className="w-full bg-transparent text-xs text-slate-800 focus:outline-none dark:text-slate-100"
                      />
                    </div>
                  ))}
                </div>

                <input
                  type="text"
                  value={q.explanation ?? ""}
                  onChange={(e) => updateQuestion(qIdx, { explanation: e.target.value })}
                  placeholder="Explanation shown after submission (optional)"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-[#1a3a9e] focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            ))}
          </div>
            </>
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
          <button
            type="submit"
            disabled={saving || loadingExisting}
            className="rounded-xl bg-[#1a3a9e] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#142d7c] disabled:opacity-50 cursor-pointer"
          >
            {saving
              ? "Saving..."
              : isEditing
                ? `Save Changes (${questions.length} ${questions.length === 1 ? "Question" : "Questions"})`
                : `Create Quiz (${questions.length} ${questions.length === 1 ? "Question" : "Questions"})`}
          </button>
        </div>
      </form>
    </div>
  );
}
