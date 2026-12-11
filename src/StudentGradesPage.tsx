"use client";

import { useEffect, useRef, useState } from "react";
import { getStudentGrades } from "./actions/student";
import { gradingScale } from "./lib/grading-scale";
import type { GradeCourse, GradeTerm } from "./lib/student-grade-report";

const linkStyle = "cursor-pointer text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-blue-300";
const disclosureStyle = "flex list-none cursor-pointer items-center justify-between gap-3 hover:bg-gray-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 [&::-webkit-details-marker]:hidden";

function Chevron({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7"
      className={`size-4 shrink-0 text-gray-500 ${className}`}>
      <path d="m7 4 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function GradingGuide() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}
        className={`inline-flex items-center gap-1.5 py-2 text-sm font-medium ${linkStyle}`}>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="size-4">
          <circle cx="10" cy="10" r="7.5" /><path d="M10 9v5m0-8v1" />
        </svg>
        Grading Guide
      </button>
      <dialog ref={dialog} aria-labelledby="grade-guide-title"
        className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-auto rounded-2xl border border-gray-200 bg-white p-5 text-gray-900 shadow-xl backdrop:bg-slate-950/50 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id="grade-guide-title" className="text-xl font-bold">Grading Guide</h2>
          <form method="dialog">
            <button aria-label="Close grading guide" className="grid size-8 cursor-pointer place-items-center rounded-md text-gray-500 hover:bg-gray-50">
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" className="size-4"><path d="m4 4 12 12M16 4 4 16" /></svg>
            </button>
          </form>
        </div>
        <p className="mt-1 text-sm text-gray-600">KOI Bachelor of Information Technology · Subject outline, section 2.8</p>
        <dl className="mt-4 divide-y divide-gray-200 border-y border-gray-200">
          {gradingScale.map(band => (
            <div key={band.code} className="py-3">
              <dt className="flex justify-between gap-3 text-sm font-semibold">
                <span>{band.name} ({band.code})</span><span className="tabular-nums">{band.range}</span>
              </dt>
              <dd className="mt-1 text-sm text-gray-600">{band.description}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-gray-600">The minimum passing mark is 50%.</p>
      </dialog>
    </>
  );
}

function CourseResults({ course }: { course: GradeCourse }) {
  const showWeight = course.rows.some(row => row.weight !== null);
  return (
    <details open className="group/course overflow-hidden rounded-xl border border-gray-200 bg-white">
      <summary className={`${disclosureStyle} border-l-[3px] border-l-blue-600 px-3 py-3 sm:px-5`}>
        <span className="min-w-0">
          <span className="block text-xs font-semibold tracking-wide text-blue-700 dark:text-blue-300">{course.code}</span>
          <span className="mt-0.5 block font-semibold leading-snug text-gray-900">{course.title}</span>
        </span>
        <Chevron className="group-open/course:rotate-90" />
      </summary>
      {course.rows.length ? (
        <table aria-label={`${course.code} assessment results`} className="w-full table-fixed border-collapse text-left text-sm">
          <thead className="border-y border-gray-200 bg-gray-50 text-xs font-medium text-gray-600">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium sm:px-5">Assessment</th>
              {showWeight && <th scope="col" className="w-14 px-1 py-2 text-right font-medium sm:w-20">Weight</th>}
              <th scope="col" className="w-24 px-3 py-2 text-right font-medium sm:w-40 sm:px-5">Mark</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {course.rows.map(({ id, title, weight, result }) => (
              <tr key={id} className="align-top">
                <th scope="row" className="px-3 py-3 font-normal sm:px-5">
                  <span className="break-words font-medium text-gray-800">{title}</span>
                  {result?.feedback && (
                    <details className="mt-1">
                      <summary aria-label={`Feedback for ${title}`} className={`w-fit text-xs font-medium ${linkStyle}`}>Feedback</summary>
                      <p className="mt-2 whitespace-pre-wrap break-words border-l-2 border-gray-200 pl-3 text-sm text-gray-600">{result.feedback}</p>
                    </details>
                  )}
                </th>
                {showWeight && <td className="px-1 py-3 text-right tabular-nums text-gray-600">{weight === null ? <span aria-label="Weight unavailable">—</span> : `${weight}%`}</td>}
                <td className="px-3 py-3 text-right sm:px-5">
                  {result ? (
                    <>
                      <span className="font-semibold tabular-nums text-gray-900">{result.score} / {result.maximum}</span>
                      {result.band && <span className="ml-1.5 inline-block text-xs font-medium text-gray-600">{result.band}</span>}
                    </>
                  ) : <span className="text-xs text-gray-500">Not released</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="border-t border-gray-100 px-4 py-3 text-sm text-gray-500">No assessment results are available for this course.</p>}
    </details>
  );
}

function Courses({ term }: { term: GradeTerm }) {
  return <div className="space-y-3">{term.courses.map(course => <CourseResults key={course.id} course={course} />)}</div>;
}

export default function StudentGradesPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getStudentGrades>> | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    getStudentGrades().then(
      response => { if (active) setData(response); },
      () => { if (active) setData({ success: false, error: "Your grades could not be loaded." }); },
    );
    return () => { active = false; };
  }, [attempt]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:p-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-3 border-b border-gray-200 pb-3">
        <h1 className="text-2xl font-bold text-gray-900">Grades</h1>
        <GradingGuide />
      </div>
      {!data && <p role="status" className="text-sm text-gray-600">Loading grades…</p>}
      {data && !data.success && (
        <div role="alert" className="text-sm text-gray-700">
          {data.error} <button type="button" className={linkStyle} onClick={() => { setData(null); setAttempt(n => n + 1); }}>Try again</button>
        </div>
      )}
      {data?.success && (
        <>
          <section aria-labelledby="current-grades-title">
            <h2 id="current-grades-title" className="text-lg font-semibold text-gray-900">Current Grades</h2>
            {data.report.current.length ? data.report.current.map(term => (
              <div key={term.label} className="mb-4">
                <h3 className="mb-2 mt-0.5 text-sm font-medium text-gray-600">{term.label}</h3>
                <Courses term={term} />
              </div>
            )) : <p className="mt-2 text-sm text-gray-600">No courses in the current trimester.</p>}
          </section>
          <section aria-labelledby="past-grades-title" className="mt-7">
            <h2 id="past-grades-title" className="mb-2 text-lg font-semibold text-gray-900">Past Grades</h2>
            {data.report.past.length ? (
              <div className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200 bg-white">
                {data.report.past.map(term => (
                  <details key={term.label} className="group/term">
                    <summary className={`${disclosureStyle} px-4 py-3 text-sm sm:px-5`}>
                      <span className="font-semibold text-gray-800">{term.label}</span>
                      <span className="ml-auto text-xs text-gray-500">{term.courses.length} {term.courses.length === 1 ? "course" : "courses"}</span>
                      <Chevron className="group-open/term:rotate-90" />
                    </summary>
                    <div className="px-2 pb-3 sm:px-4"><Courses term={term} /></div>
                  </details>
                ))}
              </div>
            ) : <p className="text-sm text-gray-600">No past trimester results.</p>}
          </section>
        </>
      )}
    </div>
  );
}
