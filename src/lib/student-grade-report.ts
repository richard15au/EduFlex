import type { Prisma, PrismaClient } from "@prisma/client";
import { assessmentBand } from "./grading-scale";

// Settings and enrolments can describe the same trimester as “Trimester 2, 2026”,
// “T2 2026” or “T226”. Keep unrecognised institution labels readable.
function trimester(value: string, academicYear?: number) {
  const label = value.trim();
  const match = /^(?:trimester\s*T?|T)\s*([1-3])(?:[\s,/-]*(\d{4}|\d{2}))?$/i.exec(label);
  if (match) {
    const year = match[2] ? Number(match[2].length === 2 ? "20" + match[2] : match[2]) : academicYear;
    if (year) return { label: `Trimester ${match[1]}, ${year}`, order: year * 10 + Number(match[1]) };
  }
  return { label, order: null };
}

type Mark = { score: number; maxScore: number; feedback: string | null; weightPct: number | null };

type Coursework = {
  id: string; slug: string | null; title: string; weightPct: number; dueDate: Date;
  gradeRecords: (Mark & { releasedAt: Date })[];
};

function distinctAssignments(items: Coursework[]) {
  // The two existing seed paths use a slug ending in "-aN" and an ID ending
  // in "-assN" for the same assessment. Match the metadata as well as the alias.
  const slugged = new Map(items.filter(item => item.slug).map(item => [item.slug, item]));
  const omit = new Set<string>();
  for (const item of items) {
    const alias = /^(.*)-ass(\d+)$/i.exec(item.id);
    if (!alias) continue;
    const original = slugged.get(`${alias[1]}-a${alias[2]}`);
    if (!original || original.id === item.id || original.title !== item.title ||
        original.weightPct !== item.weightPct || original.dueDate.getTime() !== item.dueDate.getTime()) continue;
    const originalRelease = original.gradeRecords[0]?.releasedAt.getTime() ?? -Infinity;
    const aliasRelease = item.gradeRecords[0]?.releasedAt.getTime() ?? -Infinity;
    omit.add(aliasRelease > originalRelease ? original.id : item.id);
  }
  return items.filter(item => !omit.has(item.id));
}

function assessment(id: string, title: string, weight: number | null, mark?: Mark) {
  return {
    id, title, weight: mark?.weightPct ?? weight,
    result: mark ? {
      score: mark.score, maximum: mark.maxScore, band: assessmentBand(mark.score, mark.maxScore),
      feedback: mark.feedback?.trim() || null,
    } : null,
  };
}

export type AssessmentRow = ReturnType<typeof assessment>;
export interface GradeCourse {
  id: string;
  code: string;
  title: string;
  rows: AssessmentRow[];
}
export interface GradeTerm {
  label: string;
  courses: GradeCourse[];
}
export interface GradeReport {
  current: GradeTerm[];
  past: GradeTerm[];
}

export async function readStudentGradeReport(db: PrismaClient, studentId: string): Promise<GradeReport> {
  const released = { studentId, isReleased: true, releasedAt: { lte: new Date() } };
  const markFields = { score: true, maxScore: true, feedback: true, weightPct: true, releasedAt: true } as const;
  const assessments = {
    where: { OR: [
      { status: "PUBLISHED" },
      { status: "ARCHIVED", gradeRecords: { some: released } },
    ] },
    select: {
      id: true, slug: true, title: true, weightPct: true, dueDate: true,
      gradeRecords: { where: released, select: markFields },
    },
  } satisfies Prisma.AssignmentFindManyArgs;

  const [settings, enrollments] = await Promise.all([
    db.systemSetting.findUnique({ where: { id: "default" }, select: { currentSemester: true, academicYear: true } }),
    db.enrollment.findMany({
      where: { studentId, status: { in: ["ENROLLED", "COMPLETED"] } },
      orderBy: [{ enrolledAt: "desc" }, { id: "asc" }],
      select: {
        id: true, semester: true, status: true,
        course: { select: {
          id: true, code: true, title: true, term: true, academicYear: true,
          assignments: assessments, quizzes: assessments,
          gradeRecords: {
            where: { ...released, assignmentId: null, quizId: null },
            orderBy: { releasedAt: "asc" },
            select: { ...markFields, id: true, itemTitle: true },
          },
        } },
      },
    }),
  ]);

  const currentTerm = settings?.currentSemester.trim()
    ? trimester(settings.currentSemester, Number(settings.academicYear)) : null;
  const current = new Map<string, GradeTerm>();
  const past = new Map<string, GradeTerm>();
  const courseIds = new Set<string>();
  const repeated = new Set<string>();
  for (const { course } of enrollments) {
    if (courseIds.has(course.id)) repeated.add(course.id);
    courseIds.add(course.id);
  }

  for (const { id, semester, status, course } of enrollments) {
    const term = trimester(semester.trim() || course.term, course.academicYear);
    if (term.order != null && currentTerm?.order != null && term.order > currentTerm.order) continue;
    const isCurrent = currentTerm ? term.label.toLowerCase() === currentTerm.label.toLowerCase() : status === "ENROLLED";
    const terms = isCurrent ? current : past;
    const group = terms.get(term.label) ?? { label: term.label, courses: [] };
    // Assessments belong to the course offering. On a repeat enrolment they
    // can only be attributed to the semester identified by that offering.
    const belongsToTerm = !repeated.has(course.id) || term.label === trimester(course.term, course.academicYear).label;
    const rows: AssessmentRow[] = [];
    if (belongsToTerm) {
      const coursework = [...distinctAssignments(course.assignments), ...course.quizzes].sort((a, b) =>
        a.dueDate.getTime() - b.dueDate.getTime() || a.title.localeCompare(b.title));
      for (const item of coursework) {
        rows.push(assessment(item.id, item.title, item.weightPct, item.gradeRecords[0]));
      }
      for (const mark of course.gradeRecords) {
        rows.push(assessment(mark.id, mark.itemTitle, mark.weightPct, mark));
      }
      // Lead with marks the student can read now, keeping assessment order within each group.
      rows.sort((a, b) => Number(b.result !== null) - Number(a.result !== null));
    }
    group.courses.push({ id, code: course.code, title: course.title, rows });
    terms.set(term.label, group);
  }

  function ordered(terms: Map<string, GradeTerm>) {
    for (const term of terms.values()) term.courses.sort((a, b) => a.code.localeCompare(b.code));
    return [...terms.values()].sort((a, b) => (trimester(b.label).order ?? 0) - (trimester(a.label).order ?? 0));
  }
  return { current: ordered(current), past: ordered(past) };
}
