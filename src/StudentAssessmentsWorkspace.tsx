"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getSessionUser } from "./auth";
import {
  getSharedSubDeliverables,
  submitSubDeliverableAction,
  type SubDeliverableItem,
} from "./assignmentData";
import {
  getCourseDetails,
} from "./actions/student";
import {
  getAssignmentSubmissionsAction,
  submitAssignmentAction,
  type VersionedSubmissionRecord,
} from "./actions/assignments";
import StudentSubjectCard from "./StudentSubjectCard";

export interface AssessmentSubject {
  code: string;
  title: string;
  term: string;
  bgColor: string;
  accentColor: string;
  svgIcon: (color: string) => React.ReactNode;
  status?: "Active" | "Completed";
}

interface AssignmentRecord {
  id: string;
  legacyId: string | null;
  title: string;
  description: string;
  dueDate: string;
  weightPct: number;
  maxScore: number;
  acceptedFormats: string[];
  maxFileSizeMb: number;
  namingConvention: string | null;
  allowResubmissions: boolean;
  instructions: Record<string, unknown> | null;
  latest: VersionedSubmissionRecord | null;
}

interface SubjectData {
  assignments: AssignmentRecord[];
  error?: string;
}

type AssessmentRoute =
  | { kind: "subjects" }
  | { kind: "legacy-assessment"; assessmentId: string }
  | { kind: "subject"; courseCode: string }
  | { kind: "overview"; courseCode: string }
  | { kind: "assessment"; courseCode: string; assessmentId: string }
  | { kind: "topic"; courseCode: string; assessmentId: string; topic: "instructions" | "resources" | "submissions" | "grades" }
  | { kind: "submission"; courseCode: string; assessmentId: string; submissionId: string };

interface UploadedFile {
  name: string;
  sizeLabel: string;
  sizeBytes: number;
  mimeType: string;
  storageKey: string;
}

interface ResourceItem {
  title: string;
  description?: string;
  url?: string;
}

const EMPTY_ROUTE: AssessmentRoute = { kind: "subjects" };

function readRoute(): AssessmentRoute {
  if (typeof window === "undefined") return EMPTY_ROUTE;
  const hash = window.location.hash;
  const value = hash.startsWith("#tab=") ? hash.slice(5) : "";
  const segments = value.split("/").map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  });

  if (segments[0] !== "assignments" || segments.length === 1) return EMPTY_ROUTE;
  if (segments[1] === "detail" && segments[2]) {
    return { kind: "legacy-assessment", assessmentId: segments[2] };
  }
  if (segments[1] === "subject" && segments[2]) {
    const courseCode = segments[2];
    if (segments[3] === "overview") return { kind: "overview", courseCode };
    if (segments[3] === "assessment" && segments[4]) {
      const assessmentId = segments[4];
      if (segments[5] === "topic" && segments[6]) {
        const topic = segments[6];
        if (topic === "instructions" || topic === "resources" || topic === "submissions" || topic === "grades") {
          return { kind: "topic", courseCode, assessmentId, topic };
        }
      }
      if (segments[5] === "submission" && segments[6]) {
        return { kind: "submission", courseCode, assessmentId, submissionId: segments[6] };
      }
      return { kind: "assessment", courseCode, assessmentId };
    }
    return { kind: "subject", courseCode };
  }
  return EMPTY_ROUTE;
}

function routeHash(route: AssessmentRoute): string {
  const encode = (value: string) => encodeURIComponent(value);
  switch (route.kind) {
    case "subjects":
      return "#tab=assignments";
    case "legacy-assessment":
      return `#tab=assignments/detail/${encode(route.assessmentId)}`;
    case "subject":
      return `#tab=assignments/subject/${encode(route.courseCode)}`;
    case "overview":
      return `#tab=assignments/subject/${encode(route.courseCode)}/overview`;
    case "assessment":
      return `#tab=assignments/subject/${encode(route.courseCode)}/assessment/${encode(route.assessmentId)}`;
    case "topic":
      return `#tab=assignments/subject/${encode(route.courseCode)}/assessment/${encode(route.assessmentId)}/topic/${route.topic}`;
    case "submission":
      return `#tab=assignments/subject/${encode(route.courseCode)}/assessment/${encode(route.assessmentId)}/submission/${encode(route.submissionId)}`;
  }
}

function dateValue(value: string | null | undefined): number {
  if (!value) return Number.NaN;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? Number.NaN : parsed;
}

function formatDate(value: string | null | undefined): string {
  const timestamp = dateValue(value);
  if (Number.isNaN(timestamp)) return "Date not set";
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(timestamp));
}

function formatDateTime(value: string | null | undefined): string {
  const timestamp = dateValue(value);
  if (Number.isNaN(timestamp)) return "Date not available";
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

function numberFromTitle(title: string, slug: string | null): number | null {
  const match = `${title} ${slug ?? ""}`.match(/(?:assessment|assignment|milestone|a|ass)[\s-]*(\d+)/i);
  return match ? Number(match[1]) : null;
}

function instructionObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function instructionStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function safeResourceUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const url = value.trim();
  return /^https?:\/\//i.test(url) || (url.startsWith("/") && !url.startsWith("//")) ? url : undefined;
}

function resourcesFrom(instructions: Record<string, unknown> | null): ResourceItem[] {
  const raw = instructions?.resources;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): ResourceItem[] => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    if (typeof record.title !== "string" || !record.title.trim()) return [];
    return [{
      title: record.title,
      description: typeof record.description === "string" ? record.description : undefined,
      url: safeResourceUrl(record.url),
    }];
  });
}

function latestRecord(value: unknown): VersionedSubmissionRecord | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.receiptNumber !== "string" || typeof record.fileName !== "string") return null;
  return {
    id: typeof record.id === "string" ? record.id : "",
    attemptNumber: typeof record.attemptNumber === "number" ? record.attemptNumber : 1,
    isLatest: true,
    receiptNumber: record.receiptNumber,
    fileName: record.fileName,
    fileSizeLabel: typeof record.fileSizeLabel === "string" ? record.fileSizeLabel : "",
    comments: typeof record.comments === "string" ? record.comments : null,
    status: (typeof record.status === "string" ? record.status : "SUBMITTED") as VersionedSubmissionRecord["status"],
    score: typeof record.score === "number" ? record.score : null,
    maxScore: typeof record.maxScore === "number" ? record.maxScore : 100,
    gradeLabel: typeof record.gradeLabel === "string" ? record.gradeLabel : null,
    feedback: typeof record.feedback === "string" ? record.feedback : null,
    submittedAt: typeof record.submittedAt === "string" ? record.submittedAt : "",
    integrityAccepted: record.integrityAccepted === true,
  };
}

function deduplicateAssessments(items: AssignmentRecord[], courseCode: string): AssignmentRecord[] {
  const unique = new Map<string, AssignmentRecord>();
  for (const item of items) {
    const key = item.title.trim().toLocaleLowerCase().replace(/\s+/g, " ");
    const current = unique.get(key);
    const number = numberFromTitle(item.title, item.id);
    const canonicalId = number ? `${courseCode.toLowerCase()}-a${number}` : null;
    if (!current || (item.id === canonicalId && current.id !== canonicalId)) unique.set(key, item);
  }
  return [...unique.values()];
}

function assessmentStatus(
  assessment: AssignmentRecord,
  deliverables: SubDeliverableItem[],
): { label: string; tone: string } {
  if (deliverables.length > 0) {
    const submitted = deliverables.filter((item) => Boolean(item.receiptNumber || item.fileName || item.submittedAt)).length;
    if (submitted === deliverables.length) return { label: "Complete", tone: "text-emerald-700 dark:text-emerald-300" };
    if (submitted > 0) return { label: "In progress", tone: "text-blue-700 dark:text-blue-300" };
  } else if (assessment.latest) {
    if (assessment.latest.score !== null || assessment.latest.feedback) {
      return { label: "Graded", tone: "text-emerald-700 dark:text-emerald-300" };
    }
    return { label: "Submitted", tone: "text-emerald-700 dark:text-emerald-300" };
  }
  const due = dateValue(assessment.dueDate);
  if (!Number.isNaN(due) && due < Date.now()) return { label: "Overdue", tone: "text-rose-700 dark:text-rose-300" };
  return { label: "Upcoming", tone: "text-gray-600 dark:text-gray-300" };
}

function subdeliverableStatus(item: SubDeliverableItem): { label: string; key: "submitted" | "available" | "overdue" | "upcoming"; tone: string } {
  const openTime = dateValue(item.opensAt);
  if (!Number.isNaN(openTime) && openTime > Date.now()) {
    return { label: "Opens later", key: "upcoming", tone: "text-gray-600 dark:text-gray-300" };
  }
  if (item.receiptNumber || item.fileName || item.submittedAt) {
    return { label: "Submitted", key: "submitted", tone: "text-emerald-700 dark:text-emerald-300" };
  }
  const due = dateValue(item.due);
  if (!Number.isNaN(due) && due < Date.now()) {
    return { label: "Overdue", key: "overdue", tone: "text-rose-700 dark:text-rose-300" };
  }
  return { label: "Available", key: "available", tone: "text-blue-700 dark:text-blue-300" };
}

function shortAssessmentName(title: string, number: number | null): string {
  return number ? `Assessment ${number}` : title;
}

function assessmentCardDescription(title: string, number: number | null): string {
  if (!number) return title;
  const prefix = new RegExp(`^Assessment\\s+${number}\\s*[:–—-]\\s*`, "i");
  return title.replace(prefix, "").trim() || title;
}

function subjectAssessmentKey(code: string, number: number | null, availableIds: ReadonlySet<string>): string | null {
  if (!number) return null;
  const expected = `${code.toLowerCase()}-ass${number}`;
  return availableIds.has(expected) ? expected : null;
}

function IconMark({ kind }: { kind: "overview" | "assessment" | "instructions" | "resources" | "submissions" | "grades" }) {
  const paths: Record<typeof kind, React.ReactNode> = {
    overview: <><path d="M4 5h16M4 10h16M4 15h10" /><path d="M18 14v6m-3-3h6" /></>,
    assessment: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h3" /></>,
    instructions: <><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 12h7M9 16h7" /></>,
    resources: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5z" /><path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20M8 7h8M8 10h6" /></>,
    submissions: <><path d="M12 16V4m0 0L7 9m5-5 5 5" /><path d="M5 14v5h14v-5" /></>,
    grades: <><path d="m4 12 5 5L20 6" /><path d="M4 5h4M4 9h2M4 21h16" /></>,
  };
  return (
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-5 w-5" strokeLinecap="round" strokeLinejoin="round">
        {paths[kind]}
      </svg>
    </span>
  );
}

function Breadcrumbs({ items, navigate }: {
  items: { label: string; route?: AssessmentRoute }[];
  navigate: (route: AssessmentRoute) => void;
}) {
  return (
    <nav aria-label="Breadcrumb" className="mb-5 text-sm">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-gray-500 dark:text-gray-400">
        {items.map((item, index) => (
          <li key={`${item.label}-${index}`} className="inline-flex items-center gap-2">
            {index > 0 && <span aria-hidden="true">/</span>}
            {item.route ? (
              <button
                type="button"
                onClick={() => navigate(item.route!)}
                className="rounded-sm hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:text-blue-300"
              >
                {item.label}
              </button>
            ) : (
              <span aria-current="page" className="font-medium text-gray-800 dark:text-gray-100">{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function TopicCard({
  kind,
  title,
  description,
  meta,
  onClick,
}: {
  kind: "overview" | "assessment" | "instructions" | "resources" | "submissions" | "grades";
  title: string;
  description: string;
  meta?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex min-h-36 w-full items-start gap-4 rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-gray-800 dark:bg-[#131b2e] dark:hover:border-blue-800"
    >
      <IconMark kind={kind} />
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-3">
          <span className="font-semibold text-gray-900 dark:text-gray-100">{title}</span>
          <span aria-hidden="true" className="text-gray-400 transition group-hover:translate-x-0.5 group-hover:text-blue-600">→</span>
        </span>
        <span className="mt-1 block text-sm leading-6 text-gray-600 dark:text-gray-400">{description}</span>
        {meta && <span className="mt-3 block text-xs font-medium text-gray-500 dark:text-gray-400">{meta}</span>}
      </span>
    </button>
  );
}

function StatusText({ label, tone }: { label: string; tone: string }) {
  return <span className={`text-sm font-medium ${tone}`}>{label}</span>;
}

export default function StudentAssessmentsWorkspace({ courses: availableCourses }: { courses: AssessmentSubject[] }) {
  const courses = useMemo(() => availableCourses.filter((course) => course.status !== "Completed"), [availableCourses]);
  const [route, setRoute] = useState<AssessmentRoute>(EMPTY_ROUTE);
  const [subjectData, setSubjectData] = useState<Record<string, SubjectData | null>>({});
  const [loading, setLoading] = useState(true);
  const [retryKey, setRetryKey] = useState(0);
  const [deliverables, setDeliverables] = useState<SubDeliverableItem[]>([]);
  const autoOpenedSingleSubject = useRef(false);
  const [childSubmissionHistory, setChildSubmissionHistory] = useState<Record<string, VersionedSubmissionRecord[]>>({});
  const [childHistoryError, setChildHistoryError] = useState(false);

  useEffect(() => {
    setRoute(readRoute());
    const syncRoute = () => setRoute(readRoute());
    window.addEventListener("popstate", syncRoute);
    window.addEventListener("hashchange", syncRoute);
    return () => {
      window.removeEventListener("popstate", syncRoute);
      window.removeEventListener("hashchange", syncRoute);
    };
  }, []);

  useEffect(() => {
    setDeliverables(getSharedSubDeliverables());
    const refresh = () => setDeliverables(getSharedSubDeliverables());
    window.addEventListener("storage", refresh);
    window.addEventListener("eduflex_assignment_sync", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("eduflex_assignment_sync", refresh);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.all(courses.map(async (subject) => {
      try {
        const response = await getCourseDetails(subject.code);
        if (!response.success || !response.course) {
          return { code: subject.code, value: null, error: response.error || "Assessment data could not be loaded." };
        }
        const availableLegacyIds = new Set(getSharedSubDeliverables().map((item) => item.assessmentId));
        const assignments: AssignmentRecord[] = response.course.assignments.map((record) => {
          const legacyNumber = numberFromTitle(record.title, record.slug);
          const legacyId = subjectAssessmentKey(subject.code, legacyNumber, availableLegacyIds);
          return {
            id: record.slug || record.id,
            legacyId,
            title: record.title,
            description: record.description || "",
            dueDate: record.dueDate,
            weightPct: record.weightPct,
            maxScore: record.maxScore,
            acceptedFormats: record.acceptedFormats,
            maxFileSizeMb: record.maxFileSizeMb,
            namingConvention: record.namingConvention,
            allowResubmissions: record.allowResubmissions,
            instructions: instructionObject(record.instructionsJson),
            latest: latestRecord(record.submission),
          };
        });
        return { code: subject.code, value: { assignments: deduplicateAssessments(assignments, subject.code) }, error: undefined };
      } catch {
        return { code: subject.code, value: null, error: "Could not load this subject’s assessment data. Try again." };
      }
    })).then((results) => {
      if (!active) return;
      const next: Record<string, SubjectData | null> = {};
      for (const result of results) {
        next[result.code] = result.value ?? { assignments: [], error: result.error || "Assessment data could not be loaded." };
      }
      setSubjectData(next);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [courses, retryKey]);

  const navigate = useCallback((next: AssessmentRoute, replace = false) => {
    const hash = routeHash(next);
    if (typeof window !== "undefined" && window.location.hash !== hash) {
      const method = replace ? "replaceState" : "pushState";
      const state = replace
        ? { assessmentWorkspace: true }
        : { assessmentWorkspace: true, parentRoute: routeHash(route) };
      window.history[method](state, "", `${window.location.pathname}${window.location.search}${hash}`);
    }
    setRoute(next);
  }, [route]);

  useEffect(() => {
    if (route.kind !== "subjects" || loading || courses.length !== 1 || autoOpenedSingleSubject.current) return;
    const onlySubject = courses[0];
    if (subjectData[onlySubject.code] && !subjectData[onlySubject.code]?.error) {
      autoOpenedSingleSubject.current = true;
      navigate({ kind: "subject", courseCode: onlySubject.code }, true);
    }
  }, [courses, loading, navigate, route.kind, subjectData]);

  const routeCourseCode = route.kind === "subjects" || route.kind === "legacy-assessment"
    ? undefined
    : route.courseCode;
  const subject = routeCourseCode
    ? courses.find((candidate) => candidate.code === routeCourseCode)
    : undefined;
  const selectedSubjectData = subject ? subjectData[subject.code] : undefined;
  const assignments = selectedSubjectData?.assignments ?? [];
  const assessment = route.kind === "legacy-assessment"
    ? Object.values(subjectData).flatMap((data) => data?.assignments ?? []).find((item) => item.id === route.assessmentId || item.legacyId === route.assessmentId)
    : route.kind !== "subjects" && route.kind !== "subject" && route.kind !== "overview"
      ? assignments.find((item) => item.id === route.assessmentId)
      : undefined;
  const assessmentDeliverables = assessment?.legacyId
    ? deliverables.filter((item) => item.assessmentId === assessment.legacyId)
    : [];
  useEffect(() => {
    if (!assessment || assessmentDeliverables.length === 0) {
      setChildSubmissionHistory({});
      setChildHistoryError(false);
      return;
    }
    let active = true;
    void getAssignmentSubmissionsAction(assessment.id).then((result) => {
      if (!active) return;
      if (!result.success) {
        setChildHistoryError(true);
        return;
      }
      const byDeliverable: Record<string, VersionedSubmissionRecord[]> = {};
      for (const record of result.submissions ?? []) {
        const submissionPoint = record.comments?.match(/Submission point:\s*([^\s]+)/)?.[1];
        if (!submissionPoint) continue;
        (byDeliverable[submissionPoint] ??= []).push(record);
      }
      setChildSubmissionHistory(byDeliverable);
      setChildHistoryError(false);
    }).catch(() => {
      if (active) setChildHistoryError(true);
    });
    return () => {
      active = false;
    };
  }, [assessment?.id, assessmentDeliverables.length, deliverables]);
  const resolvedAssessmentDeliverables = assessmentDeliverables.map((item) => {
    const records = childSubmissionHistory[item.id] ?? [];
    const latest = records.find((record) => record.isLatest);
    if (!latest) return item;
    return {
      ...item,
      status: "Submitted (Verified)" as const,
      receiptNumber: latest.receiptNumber,
      fileName: latest.fileName,
      fileSize: latest.fileSizeLabel,
      submittedAt: latest.submittedAt,
      comments: latest.comments ?? item.comments,
      attemptNumber: latest.attemptNumber,
      score: latest.score === null ? item.score : `${latest.score}/${latest.maxScore}`,
      feedback: latest.feedback ?? item.feedback,
    };
  });

  useEffect(() => {
    if (route.kind !== "legacy-assessment" || !assessment) return;
    navigate({
      kind: "assessment",
      courseCode: courses.find((candidate) =>
        subjectData[candidate.code]?.assignments.some((item) => item.id === assessment.id)
      )?.code ?? "",
      assessmentId: assessment.id,
    }, true);
  }, [assessment, courses, navigate, route, subjectData]);

  const goBack = () => {
    if (route.kind === "subjects") return;
    const parent: AssessmentRoute = route.kind === "subject"
      ? { kind: "subjects" }
      : route.kind === "overview"
        ? { kind: "subject", courseCode: route.courseCode }
        : route.kind === "assessment"
          ? { kind: "subject", courseCode: route.courseCode }
          : route.kind === "submission"
            ? { kind: "topic", courseCode: route.courseCode, assessmentId: route.assessmentId, topic: "submissions" }
            : route.kind === "topic"
            ? { kind: "assessment", courseCode: route.courseCode, assessmentId: route.assessmentId }
            : { kind: "subjects" };
    if (window.history.state?.assessmentWorkspace && window.history.state?.parentRoute) window.history.back();
    else navigate(parent, true);
  };

  const title = route.kind === "subjects" ? "Assessments"
    : route.kind === "subject" ? subject?.title ?? "Subject assessments"
      : route.kind === "overview" ? "Assessment overview"
        : route.kind === "assessment" ? assessment?.title ?? "Assessment workspace"
          : route.kind === "topic" ? ({
            instructions: "Instructions",
            resources: "Resources",
            submissions: "Submissions",
            grades: "Grades and feedback",
          }[route.topic])
            : route.kind === "submission" ? route.submissionId === "parent"
              ? assessment?.title ?? "Submit assessment"
              : resolvedAssessmentDeliverables.find((item) => item.id === route.submissionId)?.title ?? "Submission"
              : "Assessment";

  const breadcrumbItems: { label: string; route?: AssessmentRoute }[] = [
    { label: "Assessments", route: { kind: "subjects" } },
  ];
  if (subject) {
    if (route.kind === "subject") {
      breadcrumbItems.push({ label: `${subject.code} · ${subject.title}` });
    } else if (route.kind === "overview") {
      breadcrumbItems.push({ label: subject.code, route: { kind: "subject", courseCode: subject.code } });
      breadcrumbItems.push({ label: "Overview" });
    } else if (route.kind === "assessment") {
      breadcrumbItems.push({ label: subject.code, route: { kind: "subject", courseCode: subject.code } });
      breadcrumbItems.push({ label: assessment?.title ?? "Assessment" });
    } else if (route.kind === "topic" || route.kind === "submission") {
      breadcrumbItems.push({ label: subject.code, route: { kind: "subject", courseCode: subject.code } });
      breadcrumbItems.push({
        label: assessment?.title ?? "Assessment",
        route: { kind: "assessment", courseCode: subject.code, assessmentId: assessment?.id ?? "" },
      });
      breadcrumbItems.push({ label: title });
    } else {
      breadcrumbItems.push({ label: title });
    }
  } else if (route.kind !== "subjects") {
    breadcrumbItems.push({ label: title });
  } else {
    breadcrumbItems[0] = { label: "Assessments" };
  }

  const renderPageError = selectedSubjectData?.error;
  const parentBackLabel = route.kind === "subject" || route.kind === "overview"
    ? route.kind === "subject" ? "subject list" : `${subject?.code ?? "subject"} topics`
    : route.kind === "assessment"
      ? subject?.title ?? "subject"
    : route.kind === "submission"
      ? "submissions"
      : route.kind === "topic"
        ? assessment?.title ?? "assessment"
        : "assessments";

  if (route.kind !== "subjects" && subject && !subjectData[subject.code] && loading) {
    return <LoadingPage />;
  }

  if (route.kind !== "subjects" && !subject) {
    return (
      <section aria-label="Assessment subject unavailable" className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          This subject is not available in your current enrolments.
        </p>
        <button type="button" onClick={() => navigate({ kind: "subjects" })} className="mt-4 rounded-lg px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-blue-300 dark:hover:bg-blue-950/40">
          Back to subjects
        </button>
      </section>
    );
  }

  if (route.kind === "legacy-assessment") {
    return <LoadingPage />;
  }

  return (
    <section aria-label="Assessment workspace" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <Breadcrumbs items={breadcrumbItems} navigate={navigate} />
      {route.kind !== "subjects" && (
        <button
          type="button"
          onClick={goBack}
          className="mb-4 inline-flex items-center gap-2 rounded-md text-sm font-medium text-gray-600 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-gray-300 dark:hover:text-blue-300"
        >
          <span aria-hidden="true">←</span> Back to {parentBackLabel}
        </button>
      )}
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">{title}</h1>
        {subject && (route.kind === "subject" || route.kind === "overview") && (
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{subject.code} · {subject.term}</p>
        )}
        {subject && assessment && route.kind !== "submission" && (
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{subject.code} · {subject.term}</p>
        )}
      </header>

      {route.kind === "subjects" && (
        loading && courses.some((item) => subjectData[item.code] === undefined)
          ? <LoadingPage embedded />
          : courses.length === 0
            ? <EmptyState message="No enrolled subjects are available." />
            : <section aria-label="Enrolled subjects" className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {courses.map((item) => {
                const loaded = subjectData[item.code];
                return (
                  <StudentSubjectCard
                    key={item.code}
                    code={item.code}
                    title={item.title}
                    term={item.term}
                    detail={loaded?.error ? "Assessments unavailable" : loaded ? `${loaded.assignments.length} assessments` : "Loading assessments…"}
                    accentColor={item.accentColor}
                    icon={item.svgIcon(item.accentColor)}
                    onSelect={() => navigate({ kind: "subject", courseCode: item.code })}
                  />
                );
              })}
            </section>
      )}

      {route.kind !== "subjects" && renderPageError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          <p>{renderPageError}</p>
          <button type="button" onClick={() => setRetryKey((key) => key + 1)} className="mt-3 rounded-md font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-blue-600">
            Retry
          </button>
        </div>
      )}

      {route.kind === "subject" && !renderPageError && (
        loading && !selectedSubjectData
          ? <LoadingPage embedded />
          : assignments.length === 0
            ? <EmptyState message="No published assessments are available for this subject." />
            : <section aria-label={`${subject?.code} assessment topics`} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <TopicCard
                kind="overview"
                title="Overview"
                description="View the assessment schedule, due dates, and weightings."
                meta={`${assignments.length} assessments`}
                onClick={() => navigate({ kind: "overview", courseCode: subject!.code })}
              />
              {assignments.map((item) => {
                const number = numberFromTitle(item.title, item.id);
                const children = item.legacyId ? deliverables.filter((child) => child.assessmentId === item.legacyId) : [];
                const status = assessmentStatus(item, children);
                return (
                  <TopicCard
                    key={item.id}
                    kind="assessment"
                    title={shortAssessmentName(item.title, number)}
                    description={assessmentCardDescription(item.title, number)}
                    meta={`${item.weightPct}% · ${status.label}`}
                    onClick={() => navigate({ kind: "assessment", courseCode: subject!.code, assessmentId: item.id })}
                  />
                );
              })}
            </section>
      )}

      {route.kind === "overview" && !renderPageError && (
        loading && !selectedSubjectData
          ? <LoadingPage embedded />
          : assignments.length === 0
            ? <EmptyState message="No assessment schedule is available for this subject." />
            : <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-[#131b2e]">
              <table className="w-full min-w-[38rem] border-collapse text-left text-sm">
                <caption className="sr-only">{subject?.code} assessment schedule</caption>
                <thead className="border-b border-gray-200 bg-gray-50 text-xs font-semibold uppercase tracking-wide text-gray-600 dark:border-gray-800 dark:bg-[#10182a] dark:text-gray-400">
                  <tr>
                    <th scope="col" className="px-5 py-3">Assessment</th>
                    <th scope="col" className="px-5 py-3">Due date</th>
                    <th scope="col" className="px-5 py-3">Weight</th>
                    <th scope="col" className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {assignments.map((item) => {
                    const children = item.legacyId ? deliverables.filter((child) => child.assessmentId === item.legacyId) : [];
                    const status = assessmentStatus(item, children);
                    return (
                      <tr key={item.id}>
                        <th scope="row" className="px-5 py-4 font-medium">
                          <button
                            type="button"
                            onClick={() => navigate({ kind: "assessment", courseCode: subject!.code, assessmentId: item.id })}
                            className="text-left text-blue-700 underline decoration-transparent underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-blue-300"
                          >
                            {item.title}
                          </button>
                        </th>
                        <td className="whitespace-nowrap px-5 py-4 text-gray-700 dark:text-gray-300">{formatDate(item.dueDate)}</td>
                        <td className="px-5 py-4 text-gray-700 dark:text-gray-300">{item.weightPct}%</td>
                        <td className="px-5 py-4"><StatusText label={status.label} tone={status.tone} /></td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-[#10182a]">
                  <tr>
                    <th scope="row" className="px-5 py-3 font-semibold text-gray-900 dark:text-gray-100">Total weighting</th>
                    <td />
                    <td className="px-5 py-3 font-semibold text-gray-900 dark:text-gray-100">
                      {assignments.reduce((sum, item) => sum + item.weightPct, 0)}%
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
      )}

      {route.kind === "assessment" && assessment && !renderPageError && (
        <AssessmentTopics
          subject={subject!}
          assessment={assessment}
          deliverables={resolvedAssessmentDeliverables}
          historyError={childHistoryError}
          navigate={navigate}
        />
      )}

      {route.kind === "topic" && assessment && !renderPageError && (
        <AssessmentTopicPage
          route={route}
          subject={subject!}
          assessment={assessment}
          deliverables={resolvedAssessmentDeliverables}
          historyError={childHistoryError}
          navigate={navigate}
        />
      )}

      {route.kind === "submission" && assessment && !renderPageError && (
        <SubmissionPage
          key={`${assessment.id}-${route.submissionId}`}
          subject={subject!}
          assessment={assessment}
          deliverable={resolvedAssessmentDeliverables.find((item) => item.id === route.submissionId) ?? null}
          onDeliverableChange={() => setDeliverables(getSharedSubDeliverables())}
        />
      )}
    </section>
  );
}

function LoadingPage({ embedded = false }: { embedded?: boolean }) {
  return (
    <div role="status" className={`${embedded ? "rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-[#131b2e]" : "mx-auto max-w-5xl px-4 py-8"} text-sm text-gray-600 dark:text-gray-400`}>
      Loading assessment information…
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return <p className="rounded-xl border border-gray-200 bg-white px-5 py-8 text-sm text-gray-600 dark:border-gray-800 dark:bg-[#131b2e] dark:text-gray-400">{message}</p>;
}

function AssessmentTopics({
  subject,
  assessment,
  deliverables,
  historyError,
  navigate,
}: {
  subject: AssessmentSubject;
  assessment: AssignmentRecord;
  deliverables: SubDeliverableItem[];
  historyError: boolean;
  navigate: (route: AssessmentRoute) => void;
}) {
  const resources = resourcesFrom(assessment.instructions);
  const hasInstructions = Boolean(assessment.description.trim()) ||
    Boolean(assessment.instructions && Object.keys(assessment.instructions).length > 0);
  const hasGrades = Boolean(assessment.latest?.score !== null && assessment.latest?.score !== undefined) ||
    Boolean(assessment.latest?.feedback) ||
    deliverables.some((item) => item.score || item.feedback);
  const topics: { kind: "instructions" | "resources" | "submissions" | "grades"; title: string; description: string; meta?: string }[] = [];
  if (hasInstructions) {
    topics.push({ kind: "instructions", title: "Instructions", description: "Read the assessment brief and requirements." });
  }
  if (resources.length > 0) {
    topics.push({ kind: "resources", title: "Resources", description: "Open the files and links provided for this assessment.", meta: `${resources.length} resources` });
  }
  topics.push({
    kind: "submissions",
    title: "Submissions",
    description: deliverables.length > 0 ? "Choose the week or part you are ready to submit." : "Upload and manage your assessment submission.",
    meta: deliverables.length > 0 ? `${deliverables.length} submission points` : undefined,
  });
  if (hasGrades) {
    topics.push({ kind: "grades", title: "Grades and feedback", description: "Review released marks and instructor feedback." });
  }
  return (
    <>
      {historyError && <p role="status" className="mb-4 text-sm text-amber-800 dark:text-amber-300">Recent submission activity could not be checked. Saved progress is still available.</p>}
      <section aria-label="Assessment topics" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {topics.map((topic) => (
          <TopicCard
            key={topic.kind}
            kind={topic.kind}
            title={topic.title}
            description={topic.description}
            meta={topic.meta}
            onClick={() => navigate({ kind: "topic", courseCode: subject.code, assessmentId: assessment.id, topic: topic.kind })}
          />
        ))}
      </section>
    </>
  );
}

function AssessmentTopicPage({
  route,
  subject,
  assessment,
  deliverables,
  historyError,
  navigate,
}: {
  route: Extract<AssessmentRoute, { kind: "topic" }>;
  subject: AssessmentSubject;
  assessment: AssignmentRecord;
  deliverables: SubDeliverableItem[];
  historyError: boolean;
  navigate: (route: AssessmentRoute) => void;
}) {
  const instructions = assessment.instructions;
  const overviewText = typeof instructions?.overview === "string" ? instructions.overview : "";
  const tasks = instructionStrings(instructions?.tasks);
  const requirements = instructionStrings(instructions?.requirements);
  const resources = resourcesFrom(instructions);

  if (route.topic === "instructions") {
    return (
      <article className="max-w-3xl rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#131b2e] sm:p-7">
        {overviewText && <p className="leading-7 text-gray-700 dark:text-gray-300">{overviewText}</p>}
        {!overviewText && assessment.description && <p className="leading-7 text-gray-700 dark:text-gray-300">{assessment.description}</p>}
        {tasks.length > 0 && (
          <section className="mt-6">
            <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">Tasks</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-gray-700 dark:text-gray-300">
              {tasks.map((task, index) => <li key={`${index}-${task}`}>{task}</li>)}
            </ol>
          </section>
        )}
        {requirements.length > 0 && (
          <section className="mt-6">
            <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">Requirements</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-gray-700 dark:text-gray-300">
              {requirements.map((requirement, index) => <li key={`${index}-${requirement}`}>{requirement}</li>)}
            </ul>
          </section>
        )}
        {!overviewText && !assessment.description && tasks.length === 0 && requirements.length === 0 && (
          <EmptyState message="No instructions have been published for this assessment." />
        )}
      </article>
    );
  }

  if (route.topic === "resources") {
    return resources.length === 0
      ? <EmptyState message="No resources have been published for this assessment." />
      : <section aria-label="Assessment resources" className="grid max-w-4xl grid-cols-1 gap-3 md:grid-cols-2">
        {resources.map((resource, index) => (
          <article key={`${resource.title}-${index}`} className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#131b2e]">
            <h2 className="font-semibold text-gray-900 dark:text-gray-100">{resource.title}</h2>
            {resource.description && <p className="mt-1 text-sm leading-6 text-gray-600 dark:text-gray-400">{resource.description}</p>}
            {resource.url && (
              <a href={resource.url} target="_blank" rel="noreferrer" className="mt-4 inline-flex rounded-md font-medium text-blue-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-blue-300">
                Open resource
              </a>
            )}
          </article>
        ))}
      </section>;
  }

  if (route.topic === "submissions") {
    if (deliverables.length === 0) {
      const status = assessmentStatus(assessment, []);
      return (
        <section className="max-w-3xl rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#131b2e] sm:p-7">
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div><dt className="text-xs font-medium uppercase tracking-wide text-gray-500">Deadline</dt><dd className="mt-1 font-medium text-gray-900 dark:text-gray-100">{formatDate(assessment.dueDate)}</dd></div>
            <div><dt className="text-xs font-medium uppercase tracking-wide text-gray-500">Weighting</dt><dd className="mt-1 font-medium text-gray-900 dark:text-gray-100">{assessment.weightPct}%</dd></div>
            <div><dt className="text-xs font-medium uppercase tracking-wide text-gray-500">Status</dt><dd className="mt-1"><StatusText {...status} /></dd></div>
          </dl>
          <button
            type="button"
            onClick={() => navigate({ kind: "submission", courseCode: subject.code, assessmentId: assessment.id, submissionId: "parent" })}
            className="mt-6 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Open submission
          </button>
        </section>
      );
    }
    const submittedCount = deliverables.filter((item) => Boolean(item.receiptNumber || item.fileName || item.submittedAt)).length;
    return (
      <section aria-label="Weekly submission schedule">
        {historyError && <p role="status" className="mb-4 text-sm text-amber-800 dark:text-amber-300">Recent submission activity could not be checked. Saved progress is still available.</p>}
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm text-gray-700 dark:text-gray-300">
            <span className="font-semibold text-gray-900 dark:text-white">{submittedCount} of {deliverables.length}</span> submitted
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400">{deliverables.length - submittedCount} remaining</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {deliverables.slice().sort((left, right) => {
            const leftKey = left.week ?? left.part ?? 0;
            const rightKey = right.week ?? right.part ?? 0;
            return leftKey - rightKey;
          }).map((item) => {
            const status = subdeliverableStatus(item);
            const label = item.week ? `Week ${item.week}` : item.part ? `Part ${item.part}` : item.title;
            const statusClasses = status.key === "submitted"
              ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/20"
              : status.key === "overdue"
                ? "border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/20"
                : status.key === "upcoming"
                  ? "border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-[#10182a]"
                  : "border-blue-200 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/20";
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate({ kind: "submission", courseCode: subject.code, assessmentId: assessment.id, submissionId: item.id })}
                className={`min-h-28 rounded-xl border p-4 text-left transition hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${statusClasses}`}
              >
                <span className="block text-base font-semibold text-gray-900 dark:text-gray-100">{label}</span>
                <span className={`mt-2 block text-xs font-medium ${status.tone}`}>{status.label}</span>
                <span className="mt-2 block text-xs text-gray-600 dark:text-gray-400">
                  {status.key === "upcoming" ? `Opens ${formatDate(item.opensAt)}` : `Due ${formatDate(item.due)}`}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  const gradedChildren = deliverables.filter((item) => item.score || item.feedback);
  const latest = assessment.latest;
  if (!latest && gradedChildren.length === 0) {
    return <EmptyState message="Grades and feedback have not been released for this assessment." />;
  }
  return (
    <section className="max-w-3xl space-y-3">
      {latest && <GradeRecordCard title="Assessment result" score={latest.score} maxScore={latest.maxScore} feedback={latest.feedback} gradeLabel={latest.gradeLabel} />}
      {gradedChildren.map((item) => <GradeRecordCard key={item.id} title={item.title} score={item.score ? Number(item.score.split("/")[0]) : null} maxScore={item.score ? Number(item.score.split("/")[1]) : null} feedback={item.feedback ?? null} />)}
    </section>
  );
}

function GradeRecordCard({
  title,
  score,
  maxScore,
  feedback,
  gradeLabel,
}: {
  title: string;
  score: number | null;
  maxScore: number | null;
  feedback: string | null;
  gradeLabel?: string | null;
}) {
  return (
    <article className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#131b2e]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-gray-900 dark:text-gray-100">{title}</h2>
        {score !== null && <p className="font-semibold text-gray-900 dark:text-gray-100">{score}{maxScore ? ` / ${maxScore}` : ""}{gradeLabel ? ` · ${gradeLabel}` : ""}</p>}
      </div>
      {feedback && <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-gray-700 dark:text-gray-300">{feedback}</p>}
    </article>
  );
}

function SubmissionPage({
  subject,
  assessment,
  deliverable,
  onDeliverableChange,
}: {
  subject: AssessmentSubject;
  assessment: AssignmentRecord;
  deliverable: SubDeliverableItem | null;
  onDeliverableChange: () => void;
}) {
  const [history, setHistory] = useState<VersionedSubmissionRecord[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [uploadedFile, setUploadedFile] = useState<UploadedFile | null>(null);
  const [uploading, setUploading] = useState(false);
  const [integrityAccepted, setIntegrityAccepted] = useState(false);
  const [comments, setComments] = useState("");
  const [learned, setLearned] = useState(deliverable?.selfReflection?.learned ?? "");
  const [growth, setGrowth] = useState(deliverable?.selfReflection?.growth ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);
  const [resubmitting, setResubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    void getAssignmentSubmissionsAction(assessment.id).then((result) => {
      if (!active) return;
      if (!result.success) {
        setHistoryError(result.error || "Submission history could not be loaded.");
        return;
      }
      setHistory(result.submissions ?? []);
      setHistoryError(null);
    }).catch(() => {
      if (active) setHistoryError("Submission history could not be loaded.");
    });
    return () => {
      active = false;
    };
  }, [assessment.id]);

  const latest = deliverable
    ? null
    : history.find((record) => record.isLatest) ?? assessment.latest;
  const hasSubmission = deliverable
    ? Boolean(deliverable.receiptNumber || deliverable.fileName || deliverable.submittedAt)
    : Boolean(latest);
  const opensAt = deliverable?.opensAt;
  const isLocked = !hasSubmission && Boolean(opensAt && dateValue(opensAt) > Date.now());
  const dueDate = deliverable?.due ?? assessment.dueDate;
  const dueTimestamp = dateValue(dueDate);
  const isOverdue = !hasSubmission && !Number.isNaN(dueTimestamp) && dueTimestamp < Date.now();
  const resources = resourcesFrom(assessment.instructions);
  const allowedFormats = assessment.acceptedFormats.length > 0 ? assessment.acceptedFormats : [];
  const acceptAttribute = allowedFormats.map((format) => format.startsWith(".") ? format.toLowerCase() : `.${format.toLowerCase()}`).join(",");
  const submissionTitle = deliverable?.title ?? assessment.title;
  const title = deliverable?.week ? `${assessment.title} · Week ${deliverable.week}` : deliverable?.title ?? assessment.title;
  const submissionInstructions = deliverable?.description || assessment.description;
  const weight = deliverable?.weight || `${assessment.weightPct}%`;
  const showUpload = !isLocked && (!hasSubmission || resubmitting);
  const feedback = deliverable?.feedback ?? latest?.feedback;
  const score = deliverable?.score
    ? deliverable.score
    : latest?.score !== null && latest?.score !== undefined
      ? `${latest.score} / ${latest.maxScore}`
      : null;

  const uploadFile = async (file?: File) => {
    if (!file) return;
    setSubmitError(null);
    const maxBytes = assessment.maxFileSizeMb * 1024 * 1024;
    if (maxBytes > 0 && file.size > maxBytes) {
      setSubmitError(`Choose a file smaller than ${assessment.maxFileSizeMb} MB.`);
      return;
    }
    if (allowedFormats.length > 0) {
      const normalizedFormats = allowedFormats.map((format) => format.replace(/^\./, "").toLowerCase());
      const extension = file.name.split(".").pop()?.toLowerCase();
      if (!extension || !normalizedFormats.includes(extension)) {
        setSubmitError(`This assessment accepts ${allowedFormats.join(", ")} files.`);
        return;
      }
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/submissions/upload", { method: "POST", body: formData });
      const data = await response.json() as {
        success?: boolean;
        error?: string;
        fileName?: string;
        fileSizeLabel?: string;
        fileSizeBytes?: number;
        mimeType?: string;
        storageKey?: string;
      };
      if (!response.ok || !data.success || !data.fileName || !data.storageKey) {
        setSubmitError(data.error || "The file could not be uploaded. Try again.");
        return;
      }
      setUploadedFile({
        name: data.fileName,
        sizeLabel: data.fileSizeLabel || `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
        sizeBytes: data.fileSizeBytes ?? file.size,
        mimeType: data.mimeType || file.type,
        storageKey: data.storageKey,
      });
    } catch {
      setSubmitError("The file could not be uploaded. Check your connection and try again.");
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    if (!uploadedFile) {
      setSubmitError("Upload a file before submitting.");
      return;
    }
    if (!integrityAccepted) {
      setSubmitError("Accept the academic integrity declaration before submitting.");
      return;
    }
    if (deliverable && (!learned.trim() || !growth.trim())) {
      setSubmitError("Complete both reflection fields before submitting.");
      return;
    }
    const user = getSessionUser();
    if (!user) {
      setSubmitError("Your session has expired. Sign in again before submitting.");
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    setSubmitNotice(null);
    try {
      const taskComments = [
        deliverable ? `Submission point: ${deliverable.id}` : "",
        comments.trim() ? `Comments:\n${comments.trim()}` : "",
        deliverable && learned.trim() ? `What I learned:\n${learned.trim()}` : "",
        deliverable && growth.trim() ? `How I grew:\n${growth.trim()}` : "",
      ].filter(Boolean).join("\n\n");
      const result = await submitAssignmentAction({
        assignmentSlugOrId: assessment.id,
        courseCode: subject.code,
        assignmentTitle: deliverable ? `${assessment.title} — ${deliverable.linkTitle}` : assessment.title,
        fileName: uploadedFile.name,
        fileSizeLabel: uploadedFile.sizeLabel,
        fileSizeBytes: uploadedFile.sizeBytes,
        mimeType: uploadedFile.mimeType,
        storageKey: uploadedFile.storageKey,
        comments: taskComments,
        integrityAccepted,
        maxScore: assessment.maxScore,
      });
      if (!result.success || !result.receiptNumber) {
        setSubmitError(result.error || "Your submission could not be recorded.");
        return;
      }
      if (deliverable) {
        const localResult = submitSubDeliverableAction(
          deliverable.id,
          uploadedFile.name,
          uploadedFile.sizeLabel,
          taskComments,
          user.email,
          user.name,
          { learned, growth },
          result.receiptNumber,
          result.attemptNumber,
        );
        if (!localResult.success) {
          setSubmitNotice("Your submission was received, but the weekly progress record could not be refreshed.");
        } else {
          onDeliverableChange();
        }
      }
      const historyResult = await getAssignmentSubmissionsAction(assessment.id);
      if (historyResult.success) setHistory(historyResult.submissions ?? []);
      setUploadedFile(null);
      setResubmitting(false);
      setIntegrityAccepted(false);
      setComments("");
      setSubmitNotice((current) => current ?? `Submission received. Receipt ${result.receiptNumber}.`);
    } catch {
      setSubmitError("Your submission could not be recorded. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const recordMarker = deliverable ? `Submission point: ${deliverable.id}` : null;
  const records = recordMarker
    ? history.filter((record) => record.comments?.includes(recordMarker))
    : history;
  const parentTitle = `${subject.code} · ${assessment.title}`;

  return (
    <div className="max-w-3xl space-y-5">
      <section className="min-w-0 space-y-5">
        <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#131b2e] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">{parentTitle}</p>
              <h2 className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">{title}</h2>
            </div>
            <span className="rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-semibold text-gray-800 dark:bg-gray-800 dark:text-gray-100">{weight}</span>
          </div>
          <dl className="mt-5 grid grid-cols-1 gap-4 border-t border-gray-100 pt-4 sm:grid-cols-2 dark:border-gray-800">
            <div><dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">Deadline</dt><dd className="mt-1 text-sm font-medium text-gray-900 dark:text-gray-100">{formatDate(dueDate)}</dd></div>
            <div><dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">Status</dt><dd className="mt-1 text-sm font-medium text-gray-900 dark:text-gray-100">{isLocked ? "Locked" : hasSubmission ? "Submitted" : isOverdue ? "Overdue" : "Available"}</dd></div>
          </dl>
        </div>

        {isLocked ? (
          <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <h3 className="font-semibold">This submission is not open yet</h3>
            <p className="mt-1">Opens {formatDate(opensAt)}. You can submit from that date.</p>
          </div>
        ) : (
          <>
            {submissionInstructions && (
              <article className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#131b2e]">
                <h3 className="font-semibold text-gray-900 dark:text-gray-100">What to submit</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-700 dark:text-gray-300">{submissionInstructions}</p>
                {deliverable?.assignedSection && <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-gray-700 dark:text-gray-300">{deliverable.assignedSection}</p>}
                {assessment.namingConvention && <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">File name: <span className="font-medium text-gray-800 dark:text-gray-200">{assessment.namingConvention}</span></p>}
              </article>
            )}

            {resources.length > 0 && (
              <section className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#131b2e]">
                <h3 className="font-semibold text-gray-900 dark:text-gray-100">Required resources</h3>
                <ul className="mt-3 space-y-2">
                  {resources.map((resource, index) => (
                    <li key={`${resource.title}-${index}`} className="text-sm">
                      {resource.url
                        ? <a href={resource.url} target="_blank" rel="noreferrer" className="font-medium text-blue-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-blue-300">{resource.title}</a>
                        : <span className="font-medium text-gray-800 dark:text-gray-200">{resource.title}</span>}
                      {resource.description && <p className="mt-1 text-gray-600 dark:text-gray-400">{resource.description}</p>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {hasSubmission && (
              <section className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 dark:border-emerald-900 dark:bg-emerald-950/20">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold text-gray-900 dark:text-gray-100">Submission record</h3>
                  <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300">{deliverable?.receiptNumber ?? latest?.receiptNumber}</span>
                </div>
                <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                  <div><dt className="text-xs text-gray-500 dark:text-gray-400">File</dt><dd className="mt-1 break-all font-medium text-gray-800 dark:text-gray-200">{deliverable?.fileName ?? latest?.fileName}</dd></div>
                  <div><dt className="text-xs text-gray-500 dark:text-gray-400">Submitted</dt><dd className="mt-1 font-medium text-gray-800 dark:text-gray-200">{deliverable?.submittedAt ?? latest?.submittedAt ?? "Recorded"}</dd></div>
                  {(deliverable?.fileSize || latest?.fileSizeLabel) && <div><dt className="text-xs text-gray-500 dark:text-gray-400">File size</dt><dd className="mt-1 font-medium text-gray-800 dark:text-gray-200">{deliverable?.fileSize ?? latest?.fileSizeLabel}</dd></div>}
                  {score && <div><dt className="text-xs text-gray-500 dark:text-gray-400">Grade</dt><dd className="mt-1 font-semibold text-gray-900 dark:text-gray-100">{score}</dd></div>}
                </dl>
                {feedback && <div className="mt-4 border-t border-emerald-200 pt-3 dark:border-emerald-900"><h4 className="text-xs font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-300">Feedback</h4><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-gray-700 dark:text-gray-300">{feedback}</p></div>}
                {deliverable?.selfReflection && !resubmitting && (
                  <div className="mt-4 border-t border-emerald-200 pt-3 dark:border-emerald-900">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-300">Your reflection</h4>
                    <p className="mt-2 text-sm leading-6 text-gray-700 dark:text-gray-300">{deliverable.selfReflection.learned}</p>
                    <p className="mt-2 text-sm leading-6 text-gray-700 dark:text-gray-300">{deliverable.selfReflection.growth}</p>
                  </div>
                )}
              </section>
            )}

            {historyError && !deliverable && <p role="status" className="text-sm text-amber-800 dark:text-amber-300">{historyError}</p>}
            {submitNotice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">{submitNotice}</p>}
            {submitError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{submitError}</p>}

            {hasSubmission && records.length > 1 && (
              <details className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#131b2e]">
                <summary className="cursor-pointer font-semibold text-gray-900 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-gray-100">Previous attempts ({records.length - 1})</summary>
                <ol className="mt-4 space-y-3">
                  {records.filter((record) => !record.isLatest).map((record) => (
                    <li key={record.id} className="border-t border-gray-100 pt-3 text-sm dark:border-gray-800">
                      <p className="font-medium text-gray-900 dark:text-gray-100">Attempt {record.attemptNumber} · {record.receiptNumber}</p>
                      <p className="mt-1 text-gray-600 dark:text-gray-400">{record.fileName} · {record.submittedAt}</p>
                    </li>
                  ))}
                </ol>
              </details>
            )}

            {showUpload ? (
              <section className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#131b2e] sm:p-6">
                <h3 className="font-semibold text-gray-900 dark:text-gray-100">{hasSubmission ? "Submit a revision" : "Submit your work"}</h3>
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                  {allowedFormats.length > 0 ? `Accepted formats: ${allowedFormats.join(", ")}.` : "Choose the required submission file."}
                  {assessment.maxFileSizeMb > 0 ? ` Maximum file size ${assessment.maxFileSizeMb} MB.` : ""}
                </p>
                <label className="mt-4 flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-gray-300 px-4 py-5 text-center hover:border-blue-400 focus-within:outline-2 focus-within:outline-blue-600 dark:border-gray-700">
                  <span className="text-sm font-medium text-blue-700 dark:text-blue-300">{uploading ? "Uploading…" : uploadedFile ? "Choose a different file" : "Choose a file to upload"}</span>
                  <span className="mt-1 text-xs text-gray-500 dark:text-gray-400">Your file is stored securely with your submission.</span>
                  <input
                    type="file"
                    accept={acceptAttribute || undefined}
                    disabled={uploading || submitting}
                    onChange={(event) => void uploadFile(event.target.files?.[0])}
                    className="sr-only"
                    aria-label="Choose assessment submission file"
                  />
                </label>
                {uploadedFile && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-gray-900/50">
                    <span className="break-all font-medium text-gray-800 dark:text-gray-200">{uploadedFile.name}</span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">{uploadedFile.sizeLabel}</span>
                  </div>
                )}

                {deliverable && (
                  <div className="mt-5 grid grid-cols-1 gap-4">
                    <label className="text-sm font-medium text-gray-800 dark:text-gray-200">
                      What did you learn?
                      <textarea value={learned} onChange={(event) => setLearned(event.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3 text-sm font-normal text-gray-900 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-gray-700 dark:bg-[#10182a] dark:text-gray-100" />
                    </label>
                    <label className="text-sm font-medium text-gray-800 dark:text-gray-200">
                      How did this work develop your approach?
                      <textarea value={growth} onChange={(event) => setGrowth(event.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3 text-sm font-normal text-gray-900 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-gray-700 dark:bg-[#10182a] dark:text-gray-100" />
                    </label>
                  </div>
                )}
                <label className="mt-4 block text-sm font-medium text-gray-800 dark:text-gray-200">
                  Comments <span className="font-normal text-gray-500">(optional)</span>
                  <textarea value={comments} onChange={(event) => setComments(event.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3 text-sm font-normal text-gray-900 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-gray-700 dark:bg-[#10182a] dark:text-gray-100" />
                </label>
                <label className="mt-4 flex items-start gap-3 text-sm leading-6 text-gray-700 dark:text-gray-300">
                  <input type="checkbox" checked={integrityAccepted} onChange={(event) => setIntegrityAccepted(event.target.checked)} className="mt-1 h-4 w-4 rounded border-gray-300 text-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600" />
                  <span>I confirm this submission is my own work and follows the academic integrity requirements.</span>
                </label>
                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={submitting || uploading || !uploadedFile || !integrityAccepted}
                  className="mt-5 w-full rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600 dark:disabled:bg-gray-700 dark:disabled:text-gray-400 sm:w-auto"
                >
                  {submitting ? "Submitting…" : hasSubmission ? "Submit revision" : `Submit ${submissionTitle}`}
                </button>
              </section>
            ) : hasSubmission && assessment.allowResubmissions && !resubmitting ? (
              <button
                type="button"
                onClick={() => {
                  setResubmitting(true);
                  setSubmitNotice(null);
                  setSubmitError(null);
                }}
                className="rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                Submit a revision
              </button>
            ) : hasSubmission && !assessment.allowResubmissions ? (
              <p className="text-sm text-gray-600 dark:text-gray-400">Resubmissions are not enabled for this assessment.</p>
            ) : null}
          </>
        )}
      </section>

    </div>
  );
}
