"use client";

import { useEffect, useState } from "react";
import { getStudentMaterials } from "./actions/student";
import { downloadMaterialDocx } from "./lib/export-docx";
import { materialGroups, type CourseResource } from "./lib/student-materials";
import StudentSubjectCard from "./StudentSubjectCard";

function ResourceRow({
  resource,
  group,
  courseCode,
  courseTitle,
}: {
  resource: CourseResource;
  group: string;
  courseCode: string;
  courseTitle: string;
}) {
  const title = resource.title === group ? resource.kind : resource.title;
  const subtitle = [
    resource.title !== group && resource.kind,
    resource.week !== group && resource.week,
    ...resource.assessments.filter(label => label !== group && label !== resource.title),
  ].filter(Boolean).join(" · ");
  const summary = (
    <span className="min-w-0">
      <span className="block break-words text-sm font-medium text-gray-800">{title}</span>
      {subtitle && <span className="mt-0.5 block text-xs text-gray-500">{subtitle}</span>}
    </span>
  );
  return (
    <li className="flex items-start gap-3 py-2.5">
      {resource.description || resource.file ? (
        <details className="group/item min-w-0 flex-1">
          <summary className="flex cursor-pointer list-none items-start gap-2 rounded text-left focus-visible:outline-blue-500 [&::-webkit-details-marker]:hidden">
            <span aria-hidden="true" className="mt-0.5 shrink-0 text-gray-500 group-open/item:rotate-90">›</span>
            {summary}
          </summary>
          <div className="ml-3 mt-2 space-y-1 border-l-2 border-gray-200 pl-3 text-sm text-gray-600">
            {resource.description && <p className="whitespace-pre-wrap break-words">{resource.description}</p>}
            {resource.file && <p className="break-words text-xs">{resource.file}</p>}
          </div>
        </details>
      ) : <div className="min-w-0 flex-1 pl-3">{summary}</div>}
      {resource.downloadHref ? (
        <a
          href={resource.downloadHref}
          download
          aria-label={`Download ${resource.title}`}
          className="shrink-0 py-1 text-sm font-medium text-blue-700 hover:underline dark:text-blue-300"
        >
          Download ↓
        </a>
      ) : resource.href ? (
        <a
          href={resource.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${resource.title}`}
          className="shrink-0 py-1 text-sm font-medium text-blue-700 hover:underline dark:text-blue-300"
        >
          Open ↗
        </a>
      ) : resource.id.startsWith("material-") && resource.description ? (
        <button
          type="button"
          onClick={() => {
            void downloadMaterialDocx({
              title: resource.title,
              course: courseCode,
              courseName: courseTitle,
              date: new Date().toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }),
              description: resource.description || "",
            });
          }}
          aria-label={`Download ${resource.title} as Word document`}
          className="shrink-0 py-1 text-sm font-medium text-blue-700 hover:underline dark:text-blue-300 cursor-pointer"
        >
          Download .docx
        </button>
      ) : null}
    </li>
  );
}

export default function LearningMaterialsPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getStudentMaterials>> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<"week" | "assessment">("week");
  const [courseFilter, setCourseFilter] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    let active = true;
    getStudentMaterials().then(
      result => { if (active) setData(result); },
      () => { if (active) setData({ success: false, error: "Your learning materials could not be loaded." }); },
    );
    return () => { active = false; };
  }, [attempt]);

  const courses = data?.success ? data.courses : [];
  const selectedCourse = courses.find(course => course.code === courseFilter);
  const visible = courses.filter(course => courseFilter === course.code).map(course => ({
    ...course, groups: materialGroups(course.resources, view, search, `${course.code} ${course.title}`),
  })).filter(course => course.groups.length);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:p-7">
      <h1 className="mb-5 text-2xl font-bold text-gray-900">Learning Materials</h1>
      {!data && <p role="status" className="text-sm text-gray-600">Loading learning materials…</p>}
      {data && !data.success && <p role="alert" className="text-sm text-gray-700">
        {data.error} <button type="button" className="text-blue-700 underline dark:text-blue-300"
          onClick={() => { setData(null); setAttempt(n => n + 1); }}>Try again</button>
      </p>}
      {data?.success && (
        <>
          {!courseFilter ? (
            courses.length ? (
              <section aria-label="Enrolled subjects" className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {courses.map(course => (
                  <StudentSubjectCard
                    key={course.code}
                    code={course.code}
                    title={course.title}
                    term=""
                    detail="Browse weekly and assessment resources"
                    icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="size-5"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M3 10h18" /></svg>}
                    onSelect={() => setCourseFilter(course.code)}
                  />
                ))}
              </section>
            ) : <p role="status" className="text-sm text-gray-600">No enrolled subjects are available.</p>
          ) : (
            <>
              <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-2 text-sm">
                <button type="button" onClick={() => { setCourseFilter(""); setSearch(""); }}
                  className="min-h-10 rounded-md px-2 font-medium text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-blue-300">
                  Learning Materials
                </button>
                <span aria-hidden="true" className="text-gray-400">/</span>
                <span className="font-medium text-gray-700 dark:text-gray-200">{selectedCourse?.code} · {selectedCourse?.title}</span>
              </nav>
              <div className="mb-3 grid items-end gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="materials-search" className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Search this subject</label>
                  <input id="materials-search" type="search" placeholder="Search learning materials"
                    value={search} onChange={event => setSearch(event.target.value)}
                    className="min-w-0 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 focus-visible:outline-2 focus-visible:outline-blue-500" />
                </div>
                <div role="group" aria-label="Group learning materials" className="flex gap-5 border-b border-gray-200 dark:border-gray-700">
                  {(["week", "assessment"] as const).map(mode => (
                    <button key={mode} type="button" aria-pressed={view === mode} onClick={() => setView(mode)}
                      className={`min-h-10 cursor-pointer border-b-2 px-1 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-500 ${view === mode ? "border-blue-600 text-blue-700 dark:text-blue-300" : "border-transparent text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"}`}>
                      {mode === "week" ? "By week" : "By assessment"}
                    </button>
                  ))}
                </div>
              </div>
              {visible.map(course => (
                <section key={course.code} aria-label={`${course.code} resources`}>
                  <div className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200 bg-white dark:divide-gray-700 dark:border-gray-700 dark:bg-[#131b2e]">
                    {course.groups.map(([label, items], index) => (
                      <details key={`${view}-${label}`} open={Boolean(search.trim()) || index === 0} className="group/section">
                        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 dark:text-gray-100 dark:hover:bg-gray-800 [&::-webkit-details-marker]:hidden sm:px-5">
                          {label}
                          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="size-4 shrink-0 text-gray-500 group-open/section:rotate-90"><path d="m6 3 5 5-5 5" /></svg>
                        </summary>
                        <ul className="mx-4 divide-y divide-gray-100 border-t border-gray-100 dark:divide-gray-700 dark:border-gray-700 sm:mx-5">
                          {items.map(item => (
                            <ResourceRow
                              key={item.id}
                              resource={item}
                              group={label}
                              courseCode={course.code}
                              courseTitle={course.title}
                            />
                          ))}
                        </ul>
                      </details>
                    ))}
                  </div>
                </section>
              ))}
              {!visible.length && <p role="status" className="text-sm text-gray-600 dark:text-gray-400">{search.trim()
                ? "No materials match your search." : "No learning materials are available for this subject."}</p>}
            </>
          )}
        </>
      )}
    </div>
  );
}
