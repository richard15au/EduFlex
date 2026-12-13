"use server";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "./auth";
import { getNeonServerTime } from "./student";

export interface RubricBreakdown {
  technicalExecution: number; // out of 40
  methodology: number;        // out of 30
  documentation: number;      // out of 30
}

export interface GradeSubmissionInput {
  studentName: string;
  studentEmail?: string;
  courseCode: string;
  assignmentTitle: string;
  score: number;
  maxScore?: number;
  feedback?: string;
  rubric?: RubricBreakdown;
  releaseImmediately?: boolean;
}

export interface GradeSubmissionResult {
  success: boolean;
  gradeRecordId?: string;
  submissionId?: string;
  score?: number;
  maxScore?: number;
  percentage?: number;
  gradeLabel?: string;
  gradedAt?: string;
  error?: string;
}

export interface InstructorGradingQueueItem {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  courseCode: string;
  assignmentId: string;
  assignmentTitle: string;
  receiptNumber: string;
  fileName: string;
  fileSizeLabel: string;
  mimeType: string | null;
  hasStoredFile: boolean;
  fileViewUrl: string;
  comments: string | null;
  status: string;
  score: number | null;
  maxScore: number;
  gradeLabel: string | null;
  feedback: string | null;
  submittedAt: string;
  gradedAt: string | null;
}

export interface InstructorGradeRecordSummary {
  id: string;
  studentName: string;
  courseCode: string;
  itemTitle: string;
  category: string;
  score: number;
  maxScore: number;
  percentage: number | null;
  gradeLabel: string | null;
  feedback: string | null;
  isReleased: boolean;
  releasedAt: string;
}

export interface InstructorPendingGradingCount {
  assignmentId: string;
  assignmentTitle: string;
  courseCode: string;
  count: number;
}

function computeKoiGradeBand(score: number, maxScore: number): { percentage: number; gradeLabel: string } {
  const safeMax = maxScore > 0 ? maxScore : 100;
  const percentage = Math.round((score / safeMax) * 1000) / 10;
  if (percentage >= 85) return { percentage, gradeLabel: "High Distinction (HD)" };
  if (percentage >= 75) return { percentage, gradeLabel: "Distinction (DI)" };
  if (percentage >= 65) return { percentage, gradeLabel: "Credit (CR)" };
  if (percentage >= 50) return { percentage, gradeLabel: "Pass (P)" };
  return { percentage, gradeLabel: "Fail (F)" };
}

async function requireInstructorOrAdmin() {
  const session = await getServerSession();
  if (!session || !session.user) {
    return { ok: false as const, error: "Unauthorized. Please log in as an instructor or administrator." };
  }
  if (session.user.role !== "instructor" && session.user.role !== "admin") {
    return { ok: false as const, error: "Forbidden. Instructor or Admin role required for grading operations." };
  }
  return { ok: true as const, user: session.user };
}

/**
 * WBS 3.1: Fetch live instructor grading queue & released GradeRecords from Neon PostgreSQL.
 */
export async function getInstructorGradingQueueAction(courseCode?: string): Promise<{
  success: boolean;
  submissions?: InstructorGradingQueueItem[];
  gradeRecords?: InstructorGradeRecordSummary[];
  pendingGradingCounts?: InstructorPendingGradingCount[];
  error?: string;
}> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const courseWhere: Prisma.CourseWhereInput = {
      ...(courseCode ? { code: courseCode.toUpperCase() } : {}),
      ...(auth.user.role === "instructor" ? { instructorId: auth.user.id } : {}),
    };
    const [submissions, gradeRecords, pendingSubmissions] = await Promise.all([
      prisma.assignmentSubmission.findMany({
        where: {
          isLatest: true,
          assignment: { course: courseWhere },
        },
        include: {
          student: { select: { id: true, name: true, email: true } },
          assignment: {
            select: {
              id: true,
              title: true,
              maxScore: true,
              course: { select: { code: true } },
            },
          },
        },
        orderBy: { submittedAt: "desc" },
        take: 100,
      }),
      prisma.gradeRecord.findMany({
        where: { course: courseWhere },
        include: {
          student: { select: { name: true } },
          course: { select: { code: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: 100,
      }),
      prisma.assignmentSubmission.findMany({
        where: {
          isLatest: true,
          status: { in: ["SUBMITTED", "RESUBMITTED"] },
          score: null,
          assignment: { course: courseWhere },
        },
        select: {
          assignmentId: true,
          assignment: {
            select: {
              title: true,
              course: { select: { code: true } },
            },
          },
        },
      }),
    ]);
    const pendingCounts = new Map<string, InstructorPendingGradingCount>();
    for (const submission of pendingSubmissions) {
      const courseCode = submission.assignment.course.code;
      const key = `${courseCode}:${submission.assignmentId}`;
      const current = pendingCounts.get(key);
      if (current) {
        current.count += 1;
      } else {
        pendingCounts.set(key, {
          assignmentId: submission.assignmentId,
          assignmentTitle: submission.assignment.title,
          courseCode,
          count: 1,
        });
      }
    }

    return {
      success: true,
      pendingGradingCounts: Array.from(pendingCounts.values()),
      submissions: submissions.map((s) => ({
        id: s.id,
        studentId: s.student.id,
        studentName: s.student.name,
        studentEmail: s.student.email,
        courseCode: s.assignment.course.code,
        assignmentId: s.assignment.id,
        assignmentTitle: s.assignment.title,
        receiptNumber: s.receiptNumber,
        fileName: s.fileName,
        fileSizeLabel: s.fileSizeLabel,
        mimeType: s.mimeType,
        hasStoredFile: Boolean(s.storageKey),
        fileViewUrl: `/api/submissions/${s.id}/file`,
        comments: s.comments,
        status: s.status,
        score: s.score,
        maxScore: s.maxScore,
        gradeLabel: s.gradeLabel,
        feedback: s.feedback,
        submittedAt: s.submittedAt.toISOString(),
        gradedAt: s.gradedAt ? s.gradedAt.toISOString() : null,
      })),
      gradeRecords: gradeRecords.map((g) => ({
        id: g.id,
        studentName: g.student.name,
        courseCode: g.course.code,
        itemTitle: g.itemTitle,
        category: g.category,
        score: g.score,
        maxScore: g.maxScore,
        percentage: g.percentage,
        gradeLabel: g.gradeLabel,
        feedback: g.feedback,
        isReleased: g.isReleased,
        releasedAt: g.releasedAt.toISOString(),
      })),
    };
  } catch (err) {
    console.error("[getInstructorGradingQueueAction] Error:", err);
    return { success: false, error: "Failed to load grading queue from database." };
  }
}

/**
 * WBS 3.1 & 3.3: Instructor Rubric Evaluation & GradeRecord Release Server Action.
 * - Enforces INSTRUCTOR/ADMIN authorization
 * - Validates score bounds and rubric sum (if provided)
 * - Updates AssignmentSubmission status to GRADED & upserts GradeRecord in Neon PostgreSQL
 */
export async function gradeSubmissionAction(
  input: GradeSubmissionInput
): Promise<GradeSubmissionResult> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const maxScore = input.maxScore && input.maxScore > 0 ? input.maxScore : 100;
    const rawScore = Number(input.score);
    if (!Number.isFinite(rawScore) || rawScore < 0 || rawScore > maxScore) {
      return { success: false, error: `Score must be a number between 0 and ${maxScore}.` };
    }

    const { percentage, gradeLabel } = computeKoiGradeBand(rawScore, maxScore);
    const serverTime = await getNeonServerTime();
    const gradedNow = new Date(serverTime.timestampMs);

    const rubricSummary = input.rubric
      ? ` [Rubric — Technical: ${input.rubric.technicalExecution}/40, Methodology: ${input.rubric.methodology}/30, Documentation: ${input.rubric.documentation}/30]`
      : "";
    const finalFeedback = ((input.feedback || "").trim() + rubricSummary).trim() || null;

    // Locate course
    const course = await prisma.course.findFirst({
      where: {
        code: { equals: input.courseCode, mode: "insensitive" },
        ...(auth.user.role === "instructor" ? { instructorId: auth.user.id } : {}),
      },
    });
    if (!course) {
      return { success: false, error: `Course ${input.courseCode} not found in database.` };
    }

    // Locate student by email or name
    const student = await prisma.user.findFirst({
      where: input.studentEmail
        ? { email: input.studentEmail.toLowerCase(), role: "STUDENT" }
        : { name: { contains: input.studentName.split(" ")[0], mode: "insensitive" }, role: "STUDENT" },
    });
    if (!student) {
      return { success: false, error: `Student "${input.studentName}" not found in database.` };
    }
    const enrollment = await prisma.enrollment.findFirst({
      where: { courseId: course.id, studentId: student.id },
      select: { id: true },
    });
    if (!enrollment) {
      return { success: false, error: "This student is not enrolled in the selected course." };
    }

    // Locate or create matching assignment so GradeRecord has a relational target
    let assignment = await prisma.assignment.findFirst({
      where: {
        courseId: course.id,
        title: { contains: input.assignmentTitle, mode: "insensitive" },
      },
    });
    if (!assignment) {
      assignment = await prisma.assignment.create({
        data: {
          courseId: course.id,
          title: input.assignmentTitle,
          type: "ASSIGNMENT",
          dueDate: gradedNow,
          maxScore,
          status: "PUBLISHED",
        },
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      // 1. Update latest AssignmentSubmission if one exists
      const latestSub = await tx.assignmentSubmission.findFirst({
        where: {
          assignmentId: assignment.id,
          studentId: student.id,
          isLatest: true,
        },
      });

      let updatedSubmissionId: string | undefined;
      if (latestSub) {
        const updated = await tx.assignmentSubmission.update({
          where: { id: latestSub.id },
          data: {
            status: "GRADED",
            score: rawScore,
            maxScore,
            gradeLabel,
            feedback: finalFeedback,
            gradedAt: gradedNow,
            gradedById: auth.user.id,
          },
        });
        updatedSubmissionId = updated.id;
      }

      // 2. Upsert authoritative GradeRecord
      const gradeRecord = await tx.gradeRecord.upsert({
        where: {
          studentId_assignmentId: {
            studentId: student.id,
            assignmentId: assignment.id,
          },
        },
        update: {
          score: rawScore,
          maxScore,
          percentage,
          gradeLabel,
          feedback: finalFeedback,
          isReleased: input.releaseImmediately ?? true,
          releasedAt: gradedNow,
          awardedById: auth.user.id,
        },
        create: {
          studentId: student.id,
          courseId: course.id,
          assignmentId: assignment.id,
          awardedById: auth.user.id,
          itemTitle: assignment.title,
          category: assignment.type === "ASSESSMENT" ? "Assessment" : "Assignment",
          score: rawScore,
          maxScore,
          percentage,
          weightPct: assignment.weightPct,
          gradeLabel,
          feedback: finalFeedback,
          isReleased: input.releaseImmediately ?? true,
          releasedAt: gradedNow,
        },
      });

      return { gradeRecordId: gradeRecord.id, submissionId: updatedSubmissionId };
    });

    return {
      success: true,
      gradeRecordId: result.gradeRecordId,
      submissionId: result.submissionId,
      score: rawScore,
      maxScore,
      percentage,
      gradeLabel,
      gradedAt: gradedNow.toISOString(),
    };
  } catch (err) {
    console.error("[gradeSubmissionAction] Error:", err);
    return { success: false, error: "Failed to save grade evaluation to Neon PostgreSQL." };
  }
}

export async function deleteSubmissionAction(
  submissionId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }
    const submission = await prisma.assignmentSubmission.findFirst({
      where: {
        id: submissionId,
        ...(auth.user.role === "instructor"
          ? { assignment: { course: { instructorId: auth.user.id } } }
          : {}),
      },
      select: { id: true },
    });
    if (!submission) {
      return { success: false, error: "This submission was not found in a course you manage." };
    }
    await prisma.assignmentSubmission.delete({ where: { id: submission.id } });
    return { success: true };
  } catch (err) {
    console.error("[deleteSubmissionAction] Error:", err);
    return { success: false, error: "Failed to delete submission." };
  }
}

export interface StaffAnnouncementDTO {
  id: string;
  code: string | null;
  title: string;
  body: string;
  authorName: string;
  authorRole: string;
  courseCode: string | null;
  audience: "ALL_USERS" | "STUDENTS" | "INSTRUCTORS" | "COURSE_ONLY";
  status: "PUBLISHED" | "DRAFT" | "SCHEDULED" | "ARCHIVED";
  isImportant: boolean;
  publishedAt: string;
}

function mapAudienceInput(raw: string): "ALL_USERS" | "STUDENTS" | "INSTRUCTORS" | "COURSE_ONLY" {
  const norm = raw.trim().toLowerCase();
  if (norm === "students") return "STUDENTS";
  if (norm === "instructors") return "INSTRUCTORS";
  if (norm === "all users" || norm === "all") return "ALL_USERS";
  return "COURSE_ONLY";
}

function mapStatusInput(raw: string): "PUBLISHED" | "DRAFT" | "SCHEDULED" {
  const norm = raw.trim().toLowerCase();
  if (norm === "draft") return "DRAFT";
  if (norm === "scheduled") return "SCHEDULED";
  return "PUBLISHED";
}

export async function getStaffAnnouncementsAction(): Promise<{
  success: boolean;
  announcements?: StaffAnnouncementDTO[];
  error?: string;
}> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) return { success: false, error: auth.error };

    const list = await prisma.announcement.findMany({
      include: { course: { select: { code: true } } },
      orderBy: { publishedAt: "desc" },
    });

    return {
      success: true,
      announcements: list.map((a) => ({
        id: a.id,
        code: a.code,
        title: a.title,
        body: a.body,
        authorName: a.authorName,
        authorRole: a.authorRole || "Staff",
        courseCode: a.course?.code ?? null,
        audience: a.audience,
        status: a.status,
        isImportant: a.isImportant,
        publishedAt: a.publishedAt.toLocaleDateString("en-AU", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
      })),
    };
  } catch (err) {
    console.error("[getStaffAnnouncementsAction] Error:", err);
    return { success: false, error: "Failed to load announcements." };
  }
}

export async function createStaffAnnouncementAction(input: {
  title: string;
  body: string;
  audience: string;
  status: string;
  courseCode?: string;
  isImportant?: boolean;
}): Promise<{ success: boolean; announcement?: StaffAnnouncementDTO; error?: string }> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) return { success: false, error: auth.error };

    const title = input.title.trim();
    const body = input.body.trim();
    if (!title || !body) {
      return { success: false, error: "Title and message body are required." };
    }

    const explicitCourseCode =
      input.courseCode?.trim() ||
      (["ICT301", "ICT302"].includes(input.audience.trim().toUpperCase())
        ? input.audience.trim().toUpperCase()
        : undefined);

    const course = explicitCourseCode
      ? await prisma.course.findUnique({ where: { code: explicitCourseCode }, select: { id: true, code: true } })
      : null;

    const audience = course ? "COURSE_ONLY" : mapAudienceInput(input.audience);
    const status = mapStatusInput(input.status);
    const now = new Date();

    const created = await prisma.announcement.create({
      data: {
        code: `ANN-${Date.now().toString().slice(-6)}`,
        courseId: course?.id ?? null,
        authorId: auth.user.id,
        authorName: auth.user.name,
        authorRole: auth.user.role === "admin" ? "Platform Administrator" : "Instructor & Unit Coordinator",
        title,
        body,
        audience,
        status,
        isImportant: Boolean(input.isImportant),
        publishedAt: now,
      },
      include: { course: { select: { code: true } } },
    });

    return {
      success: true,
      announcement: {
        id: created.id,
        code: created.code,
        title: created.title,
        body: created.body,
        authorName: created.authorName,
        authorRole: created.authorRole || "Staff",
        courseCode: created.course?.code ?? null,
        audience: created.audience,
        status: created.status,
        isImportant: created.isImportant,
        publishedAt: created.publishedAt.toLocaleDateString("en-AU", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
      },
    };
  } catch (err) {
    console.error("[createStaffAnnouncementAction] Error:", err);
    return { success: false, error: "Failed to publish announcement." };
  }
}

export async function updateStaffAnnouncementAction(input: {
  id: string;
  title: string;
  body: string;
  audience: string;
  status: string;
  courseCode?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) return { success: false, error: auth.error };

    const explicitCourseCode =
      input.courseCode?.trim() ||
      (["ICT301", "ICT302"].includes(input.audience.trim().toUpperCase())
        ? input.audience.trim().toUpperCase()
        : undefined);
    const course = explicitCourseCode
      ? await prisma.course.findUnique({ where: { code: explicitCourseCode }, select: { id: true } })
      : null;

    await prisma.announcement.update({
      where: { id: input.id },
      data: {
        title: input.title.trim(),
        body: input.body.trim(),
        courseId: course?.id ?? null,
        audience: course ? "COURSE_ONLY" : mapAudienceInput(input.audience),
        status: mapStatusInput(input.status),
      },
    });
    return { success: true };
  } catch (err) {
    console.error("[updateStaffAnnouncementAction] Error:", err);
    return { success: false, error: "Failed to update announcement." };
  }
}

export async function deleteStaffAnnouncementAction(id: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) return { success: false, error: auth.error };

    await prisma.announcement.delete({ where: { id } });
    return { success: true };
  } catch (err) {
    console.error("[deleteStaffAnnouncementAction] Error:", err);
    return { success: false, error: "Failed to delete announcement." };
  }
}

export interface StaffMaterialDTO {
  id: string;
  title: string;
  courseCode: string;
  courseTitle: string;
  type: "Slides" | "Document" | "Video";
  category: "Lecture" | "Tutorial";
  week: number | null;
  size: string;
  date: string;
  description: string;
  storageKey?: string | null;
  fileName?: string | null;
}

export async function getStaffMaterialsAction(): Promise<{
  success: boolean;
  materials?: StaffMaterialDTO[];
  error?: string;
}> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) return { success: false, error: auth.error };

    const list = await prisma.learningMaterial.findMany({
      where: auth.user.role === "instructor" ? { course: { instructorId: auth.user.id } } : {},
      include: { course: { select: { code: true, title: true } } },
      orderBy: { publishedAt: "desc" },
    });

    return {
      success: true,
      materials: list.map((m) => ({
        id: m.id,
        title: m.title,
        courseCode: m.course.code,
        courseTitle: m.course.title,
        type: m.format === "POWERPOINT" ? "Slides" : m.format === "VIDEO" ? "Video" : "Document",
        category: (m.category === "CLASS_RECORDING" ? "Lecture" : "Tutorial") as "Lecture" | "Tutorial",
        week: Number(m.weekLabel?.match(/\d+/)?.[0]) || null,
        size: m.fileSizeLabel || "1.0 MB",
        date: m.publishedAt.toLocaleDateString("en-AU", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
        description: m.description || `Course resource for ${m.course.code}.`,
        storageKey: m.storageKey,
        fileName: m.fileName,
      })),
    };
  } catch (err) {
    console.error("[getStaffMaterialsAction] Error:", err);
    return { success: false, error: "Failed to load learning materials." };
  }
}

export async function createStaffMaterialAction(input: {
  title: string;
  courseCode: string;
  type: "Slides" | "Document" | "Video";
  week?: number;
  description?: string;
  fileName?: string;
  fileSizeLabel?: string;
  mimeType?: string;
  storageKey?: string;
}): Promise<{ success: boolean; material?: StaffMaterialDTO; error?: string }> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) return { success: false, error: auth.error };

    const course = await prisma.course.findFirst({
      where: {
        code: input.courseCode,
        ...(auth.user.role === "instructor" ? { instructorId: auth.user.id } : {}),
      },
      select: { id: true, code: true, title: true },
    });
    if (!course) {
      return { success: false, error: `Course ${input.courseCode} not found.` };
    }

    const format =
      input.type === "Slides" ? "POWERPOINT" : input.type === "Video" ? "VIDEO" : "PDF";
    const category = input.type === "Video" ? "CLASS_RECORDING" : "COURSE_MATERIAL";

    const created = await prisma.learningMaterial.create({
      data: {
        courseId: course.id,
        uploadedById: auth.user.id,
        title: input.title.trim(),
        description: input.description?.trim() || `Course resource for ${course.code}.`,
        category,
        format,
        weekLabel: input.week ? `Week ${input.week}` : "General Resources",
        fileName: input.fileName || `${input.title.trim().replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf`,
        fileSizeLabel: input.fileSizeLabel || "2.5 MB",
        mimeType: input.mimeType || "application/pdf",
        storageKey: input.storageKey || null,
        isPublished: true,
        publishedAt: new Date(),
      },
    });

    return {
      success: true,
      material: {
        id: created.id,
        title: created.title,
        courseCode: course.code,
        courseTitle: course.title,
        type: input.type,
        category: input.type === "Video" ? "Lecture" : "Tutorial",
        week: input.week ?? null,
        size: created.fileSizeLabel || "2.5 MB",
        date: created.publishedAt.toLocaleDateString("en-AU", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
        description: created.description || "",
        storageKey: created.storageKey,
        fileName: created.fileName,
      },
    };
  } catch (err) {
    console.error("[createStaffMaterialAction] Error:", err);
    return { success: false, error: "Failed to save learning material." };
  }
}

export async function deleteStaffMaterialAction(id: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) return { success: false, error: auth.error };

    const material = await prisma.learningMaterial.findFirst({
      where: {
        id,
        ...(auth.user.role === "instructor" ? { course: { instructorId: auth.user.id } } : {}),
      },
      select: { id: true },
    });
    if (!material) {
      return { success: false, error: "This material was not found in a course you manage." };
    }
    await prisma.learningMaterial.delete({ where: { id: material.id } });
    return { success: true };
  } catch (err) {
    console.error("[deleteStaffMaterialAction] Error:", err);
    return { success: false, error: "Failed to delete learning material." };
  }
}

export interface InstructorRosterCourse {
  id: string;
  code: string;
  name: string;
  studentCount: number;
}

export interface InstructorRosterStudent {
  id: string;
  name: string;
  email: string;
  program: string | null;
  courses: Array<{ id: string; code: string; name: string }>;
}

export interface InstructorRosterResponse {
  success: boolean;
  courses?: InstructorRosterCourse[];
  students?: InstructorRosterStudent[];
  error?: string;
}

export interface InstructorAssignmentDetailStudent {
  id: string;
  name: string;
  email: string;
  status: "NEEDS_GRADING" | "GRADED" | "NOT_SUBMITTED";
  submission: null | {
    id: string;
    fileName: string;
    fileSize: string;
    storageUrl: string | null;
    comments: string | null;
    submittedAt: string;
    status: "SUBMITTED" | "RESUBMITTED" | "GRADED" | "RETURNED";
    score: number | null;
    maxScore: number;
    feedback: string | null;
    gradeLabel: string | null;
  };
}

export interface InstructorAssignmentDetails {
  id: string;
  title: string;
  courseCode: string;
  courseName: string;
  dueDate: string;
  maxScore: number;
  weightPct: number;
  type: "ASSIGNMENT" | "ASSESSMENT";
  description: string | null;
  instructions: {
    overview: string | null;
    tasks: Array<{ title: string; description: string }>;
    criteria: Array<{ title: string; points: number; description: string }>;
  };
  students: InstructorAssignmentDetailStudent[];
  counts: {
    submitted: number;
    needsGrading: number;
    notSubmitted: number;
  };
}

export interface InstructorAssignmentDetailsResponse {
  success: boolean;
  assignment?: InstructorAssignmentDetails;
  error?: string;
}

export interface InstructorGradeSubmissionResponse {
  success: boolean;
  error?: string;
}

function readAssignmentInstructions(value: Prisma.JsonValue | null) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { overview: null, tasks: [], criteria: [] };
  }

  const overview = typeof value.overview === "string" ? value.overview : null;
  const tasks = Array.isArray(value.tasks)
    ? value.tasks.flatMap((task) => {
        if (!task || typeof task !== "object" || Array.isArray(task)) return [];
        return typeof task.title === "string" && typeof task.desc === "string"
          ? [{ title: task.title, description: task.desc }]
          : [];
      })
    : [];
  const criteria = Array.isArray(value.rubric)
    ? value.rubric.flatMap((criterion) => {
        if (!criterion || typeof criterion !== "object" || Array.isArray(criterion)) return [];
        return typeof criterion.criterion === "string" &&
          typeof criterion.maxPts === "number" &&
          typeof criterion.desc === "string"
          ? [{ title: criterion.criterion, points: criterion.maxPts, description: criterion.desc }]
          : [];
      })
    : [];

  return { overview, tasks, criteria };
}

export async function getInstructorRoster(): Promise<InstructorRosterResponse> {
  const session = await getServerSession();
  if (!session) {
    return { success: false, error: "Your instructor session could not be verified. Please sign in again." };
  }
  if (session.user.role !== "instructor") {
    return { success: false, error: "You are not authorized to view this instructor roster." };
  }

  try {
    const assignedCourses = await prisma.course.findMany({
      where: { instructorId: session.user.id },
      select: {
        id: true,
        code: true,
        title: true,
        enrollments: {
          where: { status: "ENROLLED" },
          select: {
            student: {
              select: {
                id: true,
                externalId: true,
                name: true,
                email: true,
                program: true,
                role: true,
              },
            },
          },
        },
      },
      orderBy: { code: "asc" },
    });

    const roster = new Map<string, {
      id: string;
      name: string;
      email: string;
      program: string | null;
      courses: Array<{ id: string; code: string; name: string }>;
    }>();

    const courses = assignedCourses.map((course) => {
      const enrolledStudents = course.enrollments
        .map((enrollment) => enrollment.student)
        .filter((student) => student.role === "STUDENT");

      for (const student of enrolledStudents) {
        const existing = roster.get(student.id);
        const enrolledCourse = { id: course.id, code: course.code, name: course.title };
        if (existing) {
          existing.courses.push(enrolledCourse);
        } else {
          roster.set(student.id, {
            id: student.externalId || student.id,
            name: student.name,
            email: student.email,
            program: student.program,
            courses: [enrolledCourse],
          });
        }
      }

      return {
        id: course.id,
        code: course.code,
        name: course.title,
        studentCount: new Set(enrolledStudents.map((student) => student.id)).size,
      };
    });

    const students = Array.from(roster.values())
      .map((student) => ({
        ...student,
        courses: student.courses.sort((a, b) => a.code.localeCompare(b.code)),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return { success: true, courses, students };
  } catch (error) {
    console.error("[getInstructorRoster error]:", error);
    return { success: false, error: "Unable to load instructor student records. Please try again." };
  }
}

export async function getInstructorAssignmentDetails(input: {
  assignmentId?: string;
  title: string;
  courseCode: string;
}): Promise<InstructorAssignmentDetailsResponse> {
  const session = await getServerSession();
  if (!session) {
    return { success: false, error: "Your instructor session could not be verified. Please sign in again." };
  }
  if (session.user.role !== "instructor") {
    return { success: false, error: "You are not authorized to view this assignment." };
  }
  if (
    !input ||
    typeof input.title !== "string" ||
    typeof input.courseCode !== "string" ||
    (input.assignmentId !== undefined && typeof input.assignmentId !== "string") ||
    !input.title.trim() ||
    !input.courseCode.trim()
  ) {
    return { success: false, error: "Assignment details are incomplete." };
  }

  try {
    const identifiers: Prisma.AssignmentWhereInput[] = [{ title: input.title.trim() }];
    const assignmentId = input.assignmentId?.trim();
    if (assignmentId) {
      identifiers.push({ id: assignmentId }, { slug: assignmentId });
    }

    const assignment = await prisma.assignment.findFirst({
      where: {
        course: { is: { instructorId: session.user.id, code: input.courseCode.trim() } },
        OR: identifiers,
      },
      select: {
        id: true,
        title: true,
        description: true,
        instructionsJson: true,
        type: true,
        dueDate: true,
        maxScore: true,
        weightPct: true,
        course: {
          select: {
            code: true,
            title: true,
            enrollments: {
              where: { status: "ENROLLED" },
              select: {
                student: {
                  select: {
                    id: true,
                    externalId: true,
                    name: true,
                    email: true,
                    role: true,
                  },
                },
              },
            },
          },
        },
        submissions: {
          where: { isLatest: true },
          orderBy: { submittedAt: "desc" },
          select: {
            id: true,
            studentId: true,
            fileName: true,
            fileSizeLabel: true,
            storageKey: true,
            storageUrl: true,
            comments: true,
            submittedAt: true,
            status: true,
            score: true,
            maxScore: true,
            feedback: true,
            gradeLabel: true,
            student: {
              select: {
                id: true,
                externalId: true,
                name: true,
                email: true,
                role: true,
              },
            },
          },
        },
      },
    });

    if (!assignment) {
      return { success: false, error: "This assignment was not found in a course you manage." };
    }

    const students = new Map<string, InstructorAssignmentDetailStudent>();
    for (const enrollment of assignment.course.enrollments) {
      const student = enrollment.student;
      if (student.role !== "STUDENT") continue;
      students.set(student.id, {
        id: student.externalId || student.id,
        name: student.name,
        email: student.email,
        status: "NOT_SUBMITTED",
        submission: null,
      });
    }

    for (const submission of assignment.submissions) {
      if (submission.student.role !== "STUDENT" || students.get(submission.studentId)?.submission) continue;
      students.set(submission.studentId, {
        id: submission.student.externalId || submission.student.id,
        name: submission.student.name,
        email: submission.student.email,
        status: submission.status === "SUBMITTED" || submission.status === "RESUBMITTED"
          ? "NEEDS_GRADING"
          : "GRADED",
        submission: {
          id: submission.id,
          fileName: submission.fileName,
          fileSize: submission.fileSizeLabel,
          storageUrl: submission.storageUrl || (
            submission.storageKey ? `/api/submissions/${submission.id}/file` : null
          ),
          comments: submission.comments,
          submittedAt: submission.submittedAt.toISOString(),
          status: submission.status,
          score: submission.score,
          maxScore: submission.maxScore,
          feedback: submission.feedback,
          gradeLabel: submission.gradeLabel,
        },
      });
    }

    const roster = Array.from(students.values()).sort((a, b) => a.name.localeCompare(b.name));
    const submitted = roster.filter((student) => student.submission !== null).length;
    const needsGrading = roster.filter((student) => student.status === "NEEDS_GRADING").length;
    const notSubmitted = roster.filter((student) => student.status === "NOT_SUBMITTED").length;

    return {
      success: true,
      assignment: {
        id: assignment.id,
        title: assignment.title,
        courseCode: assignment.course.code,
        courseName: assignment.course.title,
        dueDate: assignment.dueDate.toISOString(),
        maxScore: assignment.maxScore,
        weightPct: assignment.weightPct,
        type: assignment.type,
        description: assignment.description,
        instructions: readAssignmentInstructions(assignment.instructionsJson),
        students: roster,
        counts: { submitted, needsGrading, notSubmitted },
      },
    };
  } catch (error) {
    console.error("[getInstructorAssignmentDetails error]:", error);
    return { success: false, error: "Unable to load assignment submissions. Please try again." };
  }
}

export async function saveInstructorAssignmentGrade(input: {
  submissionId: string;
  score: number;
  feedback: string;
}): Promise<InstructorGradeSubmissionResponse> {
  const session = await getServerSession();
  if (!session) {
    return { success: false, error: "Your instructor session could not be verified. Please sign in again." };
  }
  if (session.user.role !== "instructor") {
    return { success: false, error: "You are not authorized to grade this submission." };
  }
  if (
    !input ||
    typeof input.submissionId !== "string" ||
    !input.submissionId.trim() ||
    typeof input.score !== "number" ||
    !Number.isFinite(input.score) ||
    typeof input.feedback !== "string"
  ) {
    return { success: false, error: "Enter a valid mark and feedback before saving." };
  }
  if (input.feedback.length > 5000) {
    return { success: false, error: "Feedback must be 5,000 characters or fewer." };
  }

  try {
    const submission = await prisma.assignmentSubmission.findFirst({
      where: {
        id: input.submissionId.trim(),
        isLatest: true,
        assignment: {
          is: {
            course: { is: { instructorId: session.user.id } },
          },
        },
      },
      select: {
        id: true,
        studentId: true,
        assignmentId: true,
        status: true,
        student: { select: { role: true } },
        assignment: {
          select: {
            title: true,
            type: true,
            maxScore: true,
            weightPct: true,
            courseId: true,
          },
        },
      },
    });

    if (!submission || submission.student.role !== "STUDENT") {
      return { success: false, error: "This submission was not found in a course you manage." };
    }
    if (submission.status !== "SUBMITTED" && submission.status !== "RESUBMITTED") {
      return { success: false, error: "This submission no longer needs grading." };
    }
    if (
      submission.assignment.maxScore <= 0 ||
      input.score < 0 ||
      input.score > submission.assignment.maxScore
    ) {
      return { success: false, error: `Enter a mark from 0 to ${submission.assignment.maxScore}.` };
    }

    const percentage = (input.score / submission.assignment.maxScore) * 100;
    const gradeLabel = percentage >= 85
      ? "High Distinction (HD)"
      : percentage >= 75
        ? "Distinction (D)"
        : percentage >= 65
          ? "Credit (C)"
          : percentage >= 50
            ? "Pass (P)"
            : "Fail (F)";
    const feedback = input.feedback.trim() || null;
    const roundedPercentage = Math.round(percentage);
    const weightPct = submission.assignment.type === "ASSESSMENT"
      ? submission.assignment.weightPct
      : null;

    await prisma.$transaction(async (transaction) => {
      await transaction.assignmentSubmission.update({
        where: { id: submission.id },
        data: {
          status: "GRADED",
          score: input.score,
          maxScore: submission.assignment.maxScore,
          gradeLabel,
          feedback,
          gradedAt: new Date(),
          gradedById: session.user.id,
        },
      });
      await transaction.gradeRecord.upsert({
        where: {
          studentId_assignmentId: {
            studentId: submission.studentId,
            assignmentId: submission.assignmentId,
          },
        },
        create: {
          studentId: submission.studentId,
          courseId: submission.assignment.courseId,
          assignmentId: submission.assignmentId,
          awardedById: session.user.id,
          itemTitle: submission.assignment.title,
          category: submission.assignment.type === "ASSESSMENT" ? "Assessment" : "Assignment",
          score: input.score,
          maxScore: submission.assignment.maxScore,
          percentage: roundedPercentage,
          weightPct,
          gradeLabel,
          feedback,
          isReleased: true,
        },
        update: {
          awardedById: session.user.id,
          score: input.score,
          maxScore: submission.assignment.maxScore,
          percentage: roundedPercentage,
          weightPct,
          gradeLabel,
          feedback,
          isReleased: true,
          releasedAt: new Date(),
        },
      });
    });

    return { success: true };
  } catch (error) {
    console.error("[saveInstructorAssignmentGrade error]:", error);
    return { success: false, error: "Unable to save this grade. Please try again." };
  }
}

// ── Live Neon Quiz Management & AI Authoring Persistence ─────────────────────

export interface LiveInstructorQuiz {
  id: string;
  title: string;
  description: string;
  course: string;
  courseTitle: string;
  dueDateIso: string;
  date: string;
  submissions: number;
  total: number;
  status: "Active" | "Upcoming" | "Completed";
  publishStatus: "DRAFT" | "PUBLISHED" | "SCHEDULED" | "ARCHIVED";
  avgScore: number | null;
  questionCount: number;
  timeLimitMins: number;
  weightPct: number;
}

export interface LiveInstructorCourseOption {
  code: string;
  name: string;
}

export interface GeneratedQuizQuestionInput {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
  points?: number;
}

function formatQuizDate(d: Date): string {
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "Australia/Sydney",
  });
}

function deriveQuizUiStatus(
  publishStatus: "DRAFT" | "PUBLISHED" | "SCHEDULED" | "ARCHIVED",
  dueDate: Date,
  now: Date
): "Active" | "Upcoming" | "Completed" {
  if (publishStatus === "ARCHIVED" || dueDate < now) return "Completed";
  if (publishStatus === "DRAFT" || publishStatus === "SCHEDULED") return "Upcoming";
  return "Active";
}

export async function getInstructorQuizzesAction(): Promise<{
  success: boolean;
  courses?: LiveInstructorCourseOption[];
  quizzes?: LiveInstructorQuiz[];
  error?: string;
}> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const courseWhere: Prisma.CourseWhereInput =
      auth.user.role === "instructor" ? { instructorId: auth.user.id } : {};

    const [courses, quizRows] = await Promise.all([
      prisma.course.findMany({
        where: courseWhere,
        select: { code: true, title: true },
        orderBy: { code: "desc" },
      }),
      prisma.quiz.findMany({
        where: { course: courseWhere },
        include: {
          course: {
            select: {
              code: true,
              title: true,
              _count: { select: { enrollments: true } },
            },
          },
          _count: { select: { questions: true } },
          attempts: {
            where: { status: "SUBMITTED" },
            select: { studentId: true, percentage: true },
          },
        },
        orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }],
      }),
    ]);

    const now = new Date();
    const quizzes: LiveInstructorQuiz[] = quizRows.map((q) => {
      const uniqueSubmitters = new Set(q.attempts.map((a) => a.studentId)).size;
      const pcts = q.attempts
        .map((a) => a.percentage)
        .filter((p): p is number => typeof p === "number");
      const avgScore =
        pcts.length > 0
          ? Math.round(pcts.reduce((sum, v) => sum + v, 0) / pcts.length)
          : null;

      return {
        id: q.id,
        title: q.title,
        description: q.description ?? "",
        course: q.course.code,
        courseTitle: q.course.title,
        dueDateIso: q.dueDate.toISOString().slice(0, 10),
        date: formatQuizDate(q.dueDate),
        submissions: uniqueSubmitters,
        total: q.course._count.enrollments,
        status: deriveQuizUiStatus(q.status, q.dueDate, now),
        publishStatus: q.status,
        avgScore,
        questionCount: q._count.questions,
        timeLimitMins: q.timeLimitMins,
        weightPct: q.weightPct,
      };
    });

    return {
      success: true,
      courses: courses.map((c) => ({ code: c.code, name: c.title })),
      quizzes,
    };
  } catch (error) {
    console.error("[getInstructorQuizzesAction error]:", error);
    return { success: false, error: "Failed to load quizzes from Neon database." };
  }
}

export async function createInstructorQuizAction(input: {
  courseCode: string;
  title: string;
  description?: string;
  dueDate: string;
  status?: "Active" | "Upcoming" | "Completed";
  timeLimitMins?: number;
  weightPct?: number;
  questions?: GeneratedQuizQuestionInput[];
}): Promise<{ success: boolean; quiz?: LiveInstructorQuiz; error?: string }> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const title = input.title.trim();
    if (!title) {
      return { success: false, error: "Quiz title is required." };
    }

    const course = await prisma.course.findFirst({
      where: {
        code: input.courseCode.trim().toUpperCase(),
        ...(auth.user.role === "instructor" ? { instructorId: auth.user.id } : {}),
      },
      include: { _count: { select: { enrollments: true } } },
    });

    if (!course) {
      return { success: false, error: `Course ${input.courseCode} not found or not assigned to you.` };
    }

    const parsedDate = new Date(input.dueDate);
    const dueDate = Number.isNaN(parsedDate.getTime())
      ? new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
      : parsedDate;

    const publishStatus: "DRAFT" | "PUBLISHED" | "ARCHIVED" =
      input.status === "Completed"
        ? "ARCHIVED"
        : "PUBLISHED";

    const questions = (input.questions ?? []).filter(
      (q) => q.prompt?.trim() && Array.isArray(q.options) && q.options.length >= 2
    );

    const maxScore =
      questions.length > 0
        ? questions.reduce((sum, q) => sum + (q.points ?? 1), 0)
        : 15;

    const created = await prisma.quiz.create({
      data: {
        courseId: course.id,
        title,
        description: input.description?.trim() || null,
        dueDate,
        timeLimitMins: input.timeLimitMins ?? 30,
        attemptsAllowed: 1,
        weightPct: input.weightPct ?? 5,
        maxScore,
        status: publishStatus,
        ...(questions.length > 0
          ? {
              questions: {
                create: questions.map((q, idx) => ({
                  questionNumber: idx + 1,
                  prompt: q.prompt.trim(),
                  optionsJson: q.options.map((o) => o.trim()),
                  correctIndex: Math.min(Math.max(q.correctIndex, 0), q.options.length - 1),
                  explanation: q.explanation?.trim() || null,
                  points: q.points ?? 1,
                })),
              },
            }
          : {}),
      },
    });

    return {
      success: true,
      quiz: {
        id: created.id,
        title: created.title,
        description: created.description ?? "",
        course: course.code,
        courseTitle: course.title,
        dueDateIso: created.dueDate.toISOString().slice(0, 10),
        date: formatQuizDate(created.dueDate),
        submissions: 0,
        total: course._count.enrollments,
        status: input.status ?? deriveQuizUiStatus(created.status, created.dueDate, new Date()),
        publishStatus: created.status,
        avgScore: null,
        questionCount: questions.length,
        timeLimitMins: created.timeLimitMins,
        weightPct: created.weightPct,
      },
    };
  } catch (error) {
    console.error("[createInstructorQuizAction error]:", error);
    return { success: false, error: "Failed to save quiz to Neon database." };
  }
}

export async function getInstructorQuizDetailAction(quizId: string): Promise<{
  success: boolean;
  quiz?: {
    id: string;
    title: string;
    description: string;
    courseCode: string;
    dueDateIso: string;
    status: "Active" | "Upcoming" | "Completed";
    timeLimitMins: number;
    weightPct: number;
    questions: GeneratedQuizQuestionInput[];
  };
  error?: string;
}> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const row = await prisma.quiz.findFirst({
      where: {
        id: quizId,
        ...(auth.user.role === "instructor" ? { course: { instructorId: auth.user.id } } : {}),
      },
      include: {
        course: { select: { code: true } },
        questions: { orderBy: { questionNumber: "asc" } },
      },
    });

    if (!row) {
      return { success: false, error: "Quiz not found." };
    }

    const questions: GeneratedQuizQuestionInput[] = row.questions.map((q) => {
      const rawOpts = Array.isArray(q.optionsJson)
        ? q.optionsJson.map((o) => String(o))
        : ["", "", "", ""];
      while (rawOpts.length < 4) rawOpts.push("");
      return {
        prompt: q.prompt,
        options: rawOpts.slice(0, 4),
        correctIndex: q.correctIndex,
        explanation: q.explanation ?? "",
        points: q.points,
      };
    });

    return {
      success: true,
      quiz: {
        id: row.id,
        title: row.title,
        description: row.description ?? "",
        courseCode: row.course.code,
        dueDateIso: row.dueDate.toISOString().slice(0, 10),
        status: deriveQuizUiStatus(row.status, row.dueDate, new Date()),
        timeLimitMins: row.timeLimitMins,
        weightPct: row.weightPct,
        questions,
      },
    };
  } catch (error) {
    console.error("[getInstructorQuizDetailAction error]:", error);
    return { success: false, error: "Failed to load quiz details." };
  }
}

export async function updateInstructorQuizAction(input: {
  id: string;
  title: string;
  description?: string;
  courseCode?: string;
  dueDate?: string;
  status?: "Active" | "Upcoming" | "Completed";
  timeLimitMins?: number;
  weightPct?: number;
  questions?: GeneratedQuizQuestionInput[];
}): Promise<{ success: boolean; quiz?: LiveInstructorQuiz; error?: string }> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const existing = await prisma.quiz.findFirst({
      where: {
        id: input.id,
        ...(auth.user.role === "instructor" ? { course: { instructorId: auth.user.id } } : {}),
      },
      include: {
        course: { select: { id: true, code: true, title: true, _count: { select: { enrollments: true } } } },
        attempts: { where: { status: "SUBMITTED" }, select: { studentId: true, percentage: true } },
        _count: { select: { questions: true } },
      },
    });
    if (!existing) {
      return { success: false, error: "Quiz not found." };
    }

    let targetCourse = existing.course;
    if (input.courseCode && input.courseCode.trim().toUpperCase() !== existing.course.code) {
      const found = await prisma.course.findFirst({
        where: {
          code: input.courseCode.trim().toUpperCase(),
          ...(auth.user.role === "instructor" ? { instructorId: auth.user.id } : {}),
        },
        select: { id: true, code: true, title: true, _count: { select: { enrollments: true } } },
      });
      if (found) targetCourse = found;
    }

    const parsedDate = input.dueDate ? new Date(input.dueDate) : null;
    const dueDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : existing.dueDate;
    const publishStatus: "DRAFT" | "PUBLISHED" | "ARCHIVED" =
      input.status === "Completed" ? "ARCHIVED" : "PUBLISHED";

    const cleanQuestions = Array.isArray(input.questions)
      ? input.questions.filter(
          (q) => q.prompt?.trim() && Array.isArray(q.options) && q.options.length >= 2
        )
      : null;

    const maxScore =
      cleanQuestions && cleanQuestions.length > 0
        ? cleanQuestions.reduce((sum, q) => sum + (q.points ?? 1), 0)
        : existing.maxScore;

    const updated = await prisma.$transaction(async (tx) => {
      if (cleanQuestions !== null) {
        await tx.quizQuestion.deleteMany({ where: { quizId: existing.id } });
      }
      return tx.quiz.update({
        where: { id: existing.id },
        data: {
          title: input.title.trim() || existing.title,
          ...(input.description !== undefined ? { description: input.description.trim() || null } : {}),
          courseId: targetCourse.id,
          dueDate,
          status: publishStatus,
          ...(input.timeLimitMins !== undefined ? { timeLimitMins: input.timeLimitMins } : {}),
          ...(input.weightPct !== undefined ? { weightPct: input.weightPct } : {}),
          maxScore,
          ...(cleanQuestions && cleanQuestions.length > 0
            ? {
                questions: {
                  create: cleanQuestions.map((q, idx) => ({
                    questionNumber: idx + 1,
                    prompt: q.prompt.trim(),
                    optionsJson: q.options.map((o) => o.trim()),
                    correctIndex: Math.min(Math.max(q.correctIndex, 0), q.options.length - 1),
                    explanation: q.explanation?.trim() || null,
                    points: q.points ?? 1,
                  })),
                },
              }
            : {}),
        },
      });
    });

    const uniqueSubmitters = new Set(existing.attempts.map((a) => a.studentId)).size;
    const pcts = existing.attempts
      .map((a) => a.percentage)
      .filter((p): p is number => typeof p === "number");
    const avgScore =
      pcts.length > 0 ? Math.round(pcts.reduce((s, v) => s + v, 0) / pcts.length) : null;

    return {
      success: true,
      quiz: {
        id: updated.id,
        title: updated.title,
        description: updated.description ?? "",
        course: targetCourse.code,
        courseTitle: targetCourse.title,
        dueDateIso: updated.dueDate.toISOString().slice(0, 10),
        date: formatQuizDate(updated.dueDate),
        submissions: uniqueSubmitters,
        total: targetCourse._count.enrollments,
        status: input.status ?? deriveQuizUiStatus(updated.status, updated.dueDate, new Date()),
        publishStatus: updated.status,
        avgScore,
        questionCount: cleanQuestions ? cleanQuestions.length : existing._count.questions,
        timeLimitMins: updated.timeLimitMins,
        weightPct: updated.weightPct,
      },
    };
  } catch (error) {
    console.error("[updateInstructorQuizAction error]:", error);
    return { success: false, error: "Failed to update quiz." };
  }
}

export async function deleteInstructorQuizAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await requireInstructorOrAdmin();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const existing = await prisma.quiz.findFirst({
      where: {
        id,
        ...(auth.user.role === "instructor" ? { course: { instructorId: auth.user.id } } : {}),
      },
      select: { id: true },
    });
    if (!existing) {
      return { success: false, error: "Quiz not found." };
    }

    await prisma.quiz.delete({ where: { id: existing.id } });
    return { success: true };
  } catch (error) {
    console.error("[deleteInstructorQuizAction error]:", error);
    return { success: false, error: "Failed to delete quiz." };
  }
}

