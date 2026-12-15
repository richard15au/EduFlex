"use server";

import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/password";
import { getServerSession } from "./auth";
import { getNeonServerTime } from "./student";
import { emitTelemetryLog } from "@/src/lib/telemetry";
import { Prisma, type AccountStatus, type ApprovalStatus, type UserRole } from "@prisma/client";

export interface AdminUserDTO {
  id: string;
  externalId: string | null;
  name: string;
  email: string;
  role: "Student" | "Instructor" | "Admin";
  status: "Active" | "Inactive" | "Pending";
  program: string | null;
  department: string | null;
  phone: string | null;
  avatarUrl?: string | null;
  joinedAt: string;
  isLocked?: boolean;
  lockedUntil?: string | null;
}

export interface AdminPendingApprovalDTO {
  id: string;
  referenceCode: string | null;
  requesterId: string;
  name: string;
  email: string;
  role: "Student" | "Instructor" | "Admin";
  actionLabel: string;
  courseCode: string | null;
  status: string;
  submittedAt: string;
}

export interface CreateAdminUserInput {
  name: string;
  email: string;
  password?: string;
  role: "Student" | "Instructor" | "Admin";
  status?: "Active" | "Inactive" | "Pending";
  externalId?: string;
  program?: string;
  department?: string;
  phone?: string;
  avatarUrl?: string | null;
}

export interface UpdateAdminUserInput {
  id: string;
  name?: string;
  email?: string;
  role?: "Student" | "Instructor" | "Admin";
  status?: "Active" | "Inactive" | "Pending";
  program?: string;
  department?: string;
  phone?: string;
  avatarUrl?: string | null;
}

function toPrismaRole(role: "Student" | "Instructor" | "Admin"): UserRole {
  if (role === "Admin") return "ADMIN";
  if (role === "Instructor") return "INSTRUCTOR";
  return "STUDENT";
}

function fromPrismaRole(role: UserRole): "Student" | "Instructor" | "Admin" {
  if (role === "ADMIN") return "Admin";
  if (role === "INSTRUCTOR") return "Instructor";
  return "Student";
}

function toPrismaStatus(status?: "Active" | "Inactive" | "Pending"): AccountStatus {
  if (status === "Inactive") return "INACTIVE";
  if (status === "Pending") return "PENDING";
  return "ACTIVE";
}

function fromPrismaStatus(status: AccountStatus): "Active" | "Inactive" | "Pending" {
  if (status === "INACTIVE" || status === "REJECTED") return "Inactive";
  if (status === "PENDING") return "Pending";
  return "Active";
}

async function requireAdminSession() {
  const session = await getServerSession();
  if (!session || !session.user) {
    return { ok: false as const, error: "Unauthorized. Please log in as an administrator." };
  }
  if (session.user.role !== "admin") {
    return { ok: false as const, error: "Forbidden. Administrator role required for this operation." };
  }
  return { ok: true as const, user: session.user };
}

/**
 * WBS 3.2: Fetch all users and pending registration/enrollment approval requests from Neon PostgreSQL.
 */
export async function getAdminUsersAndApprovalsAction(): Promise<{
  success: boolean;
  users?: AdminUserDTO[];
  pendingApprovals?: AdminPendingApprovalDTO[];
  error?: string;
}> {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const [users, approvals] = await Promise.all([
      prisma.user.findMany({
        select: {
          id: true,
          externalId: true,
          name: true,
          email: true,
          role: true,
          status: true,
          program: true,
          department: true,
          phone: true,
          avatarUrl: true,
          joinedAt: true,
          lockedUntil: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.approvalRequest.findMany({
        where: { status: "PENDING" },
        include: {
          requester: {
            select: { id: true, name: true, email: true, role: true },
          },
          course: {
            select: { code: true },
          },
        },
        orderBy: { submittedAt: "desc" },
      }),
    ]);

    const now = new Date();
    return {
      success: true,
      users: users.map((u) => {
        const isLocked = Boolean(u.lockedUntil && u.lockedUntil > now);
        return {
          id: u.id,
          externalId: u.externalId,
          name: u.name,
          email: u.email,
          role: fromPrismaRole(u.role),
          status: fromPrismaStatus(u.status),
          program: u.program,
          department: u.department,
          phone: u.phone,
          avatarUrl: u.avatarUrl,
          joinedAt: u.joinedAt.toISOString(),
          isLocked,
          lockedUntil: isLocked && u.lockedUntil ? u.lockedUntil.toISOString() : null,
        };
      }),
      pendingApprovals: approvals.map((a) => ({
        id: a.id,
        referenceCode: a.referenceCode,
        requesterId: a.requester.id,
        name: a.requester.name,
        email: a.requester.email,
        role: fromPrismaRole(a.requestedRole),
        actionLabel: a.actionLabel,
        courseCode: a.course?.code ?? null,
        status: a.status,
        submittedAt: a.submittedAt.toISOString(),
      })),
    };
  } catch (err) {
    console.error("[getAdminUsersAndApprovalsAction] Error:", err);
    return { success: false, error: "Failed to load users and approval queue." };
  }
}

/**
 * WBS 3.2: Create a new user in Neon PostgreSQL with hashed password & institutional ID.
 */
export async function createAdminUserAction(input: CreateAdminUserInput): Promise<{
  success: boolean;
  user?: AdminUserDTO;
  error?: string;
}> {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const name = input.name?.trim();
    const email = input.email?.trim().toLowerCase();
    if (!name || !email) {
      return { success: false, error: "Name and email are required." };
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return { success: false, error: `A user with email ${email} already exists.` };
    }

    const rawPassword = input.password && input.password.length >= 6 ? input.password : "EduFlex2026!";
    const passwordHash = await hashPassword(rawPassword);
    const prismaRole = toPrismaRole(input.role);
    const prismaStatus = toPrismaStatus(input.status);
    const generatedExternalId =
      input.externalId?.trim() ||
      (prismaRole === "STUDENT"
        ? `200${Date.now().toString().slice(-5)}`
        : `${prismaRole === "ADMIN" ? "ADM" : "INS"}-${Date.now().toString().slice(-6)}`);

    const created = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role: prismaRole,
        status: prismaStatus,
        externalId: generatedExternalId,
        program: input.program ?? (prismaRole === "STUDENT" ? "BS Information Technology" : null),
        department: input.department ?? (prismaRole !== "STUDENT" ? "School of ICT" : null),
        phone: input.phone ?? null,
        avatarUrl: input.avatarUrl ?? null,
        emailVerified: true,
      },
      select: {
        id: true,
        externalId: true,
        name: true,
        email: true,
        role: true,
        status: true,
        program: true,
        department: true,
        phone: true,
        avatarUrl: true,
        joinedAt: true,
      },
    });

    return {
      success: true,
      user: {
        id: created.id,
        externalId: created.externalId,
        name: created.name,
        email: created.email,
        role: fromPrismaRole(created.role),
        status: fromPrismaStatus(created.status),
        program: created.program,
        department: created.department,
        phone: created.phone,
        avatarUrl: created.avatarUrl,
        joinedAt: created.joinedAt.toISOString(),
      },
    };
  } catch (err) {
    console.error("[createAdminUserAction] Error:", err);
    return { success: false, error: "Failed to create user in Neon PostgreSQL." };
  }
}

/**
 * WBS 3.2: Update an existing user record in Neon PostgreSQL.
 */
export async function updateAdminUserAction(input: UpdateAdminUserInput): Promise<{
  success: boolean;
  user?: AdminUserDTO;
  error?: string;
}> {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    if (!input.id) {
      return { success: false, error: "User ID is required." };
    }

    const updated = await prisma.user.update({
      where: { id: input.id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.email !== undefined ? { email: input.email.trim().toLowerCase() } : {}),
        ...(input.role !== undefined ? { role: toPrismaRole(input.role) } : {}),
        ...(input.status !== undefined ? { status: toPrismaStatus(input.status) } : {}),
        ...(input.program !== undefined ? { program: input.program } : {}),
        ...(input.department !== undefined ? { department: input.department } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
      },
      select: {
        id: true,
        externalId: true,
        name: true,
        email: true,
        role: true,
        status: true,
        program: true,
        department: true,
        phone: true,
        avatarUrl: true,
        joinedAt: true,
      },
    });

    return {
      success: true,
      user: {
        id: updated.id,
        externalId: updated.externalId,
        name: updated.name,
        email: updated.email,
        role: fromPrismaRole(updated.role),
        status: fromPrismaStatus(updated.status),
        program: updated.program,
        department: updated.department,
        phone: updated.phone,
        avatarUrl: updated.avatarUrl,
        joinedAt: updated.joinedAt.toISOString(),
      },
    };
  } catch (err) {
    console.error("[updateAdminUserAction] Error:", err);
    return { success: false, error: "Failed to update user in Neon PostgreSQL." };
  }
}

/**
 * WBS 3.2: Delete a user from Neon PostgreSQL (with self-deletion protection).
 */
export async function deleteAdminUserAction(userId: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    if (userId === auth.user.id) {
      return { success: false, error: "Administrators cannot delete their own active account." };
    }

    await prisma.user.delete({ where: { id: userId } });
    return { success: true };
  } catch (err) {
    console.error("[deleteAdminUserAction] Error:", err);
    return { success: false, error: "Failed to delete user from Neon PostgreSQL." };
  }
}

/**
 * Reset a user's TOTP MFA enrollment so they can re-enroll on next sign-in.
 */
export async function resetAdminUserMfaAction(userId: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: {
          totpEnabled: false,
          totpSecretEnc: null,
          mfaBackupCodesJson: Prisma.JsonNull,
        },
      }),
      prisma.mfaChallenge.deleteMany({ where: { userId } }),
    ]);

    return { success: true };
  } catch (err) {
    console.error("[resetAdminUserMfaAction] Error:", err);
    return { success: false, error: "Failed to reset user MFA." };
  }
}

/**
 * Unlock a user account that was temporarily locked due to failed login/MFA attempts.
 */
export async function unlockAdminUserAction(userId: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
      select: { id: true, role: true },
    });

    void emitTelemetryLog("info", "auth.lockout.unlocked", {
      targetRole: updated.role.toLowerCase(),
      unlockedByRole: auth.user.role,
    });

    return { success: true };
  } catch (err) {
    console.error("[unlockAdminUserAction] Error:", err);
    return { success: false, error: "Failed to unlock user account." };
  }
}

/**
 * WBS 3.2: Approve or Reject a single pending registration/approval request.
 */
export async function reviewApprovalRequestAction(input: {
  approvalId: string;
  decision: "APPROVED" | "REJECTED";
  notes?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const serverTime = await getNeonServerTime();
    const reviewedNow = new Date(serverTime.timestampMs);

    await prisma.$transaction(async (tx) => {
      const approval = await tx.approvalRequest.update({
        where: { id: input.approvalId },
        data: {
          status: input.decision as ApprovalStatus,
          reviewedAt: reviewedNow,
          reviewedById: auth.user.id,
          ...(input.notes ? { notes: input.notes } : {}),
        },
      });

      await tx.user.update({
        where: { id: approval.requesterId },
        data: {
          status: input.decision === "APPROVED" ? "ACTIVE" : "REJECTED",
          ...(input.decision === "APPROVED" ? { role: approval.requestedRole } : {}),
        },
      });
    });

    return { success: true };
  } catch (err) {
    console.error("[reviewApprovalRequestAction] Error:", err);
    return { success: false, error: "Failed to process approval request." };
  }
}

/**
 * WBS 3.2: Atomically approve all pending registration/enrollment requests.
 */
export async function approveAllPendingAction(): Promise<{
  success: boolean;
  approvedCount?: number;
  error?: string;
}> {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const serverTime = await getNeonServerTime();
    const reviewedNow = new Date(serverTime.timestampMs);

    const pendingList = await prisma.approvalRequest.findMany({
      where: { status: "PENDING" },
      select: { id: true, requesterId: true, requestedRole: true },
    });

    if (pendingList.length === 0) {
      return { success: true, approvedCount: 0 };
    }

    await prisma.$transaction(async (tx) => {
      await tx.approvalRequest.updateMany({
        where: { id: { in: pendingList.map((p) => p.id) } },
        data: {
          status: "APPROVED",
          reviewedAt: reviewedNow,
          reviewedById: auth.user.id,
        },
      });

      for (const item of pendingList) {
        await tx.user.update({
          where: { id: item.requesterId },
          data: {
            status: "ACTIVE",
            role: item.requestedRole,
          },
        });
      }
    });

    return { success: true, approvedCount: pendingList.length };
  } catch (err) {
    console.error("[approveAllPendingAction] Error:", err);
    return { success: false, error: "Failed to approve pending requests." };
  }
}

export interface AdminCoursePerformanceDTO {
  code: string;
  name: string;
  faculty: string;
  instructor: string;
  enrolled: number;
  capacity: number;
  status: string;
  term: string;
  avgScore: number;
  submissionsCount: number;
  gradedCount: number;
}

export interface AdminAnalyticsDTO {
  totalStudents: number;
  totalInstructors: number;
  totalAdmins: number;
  activeUsersCount: number;
  activeSessionsCount: number;
  activeCourses: number;
  totalEnrollments: number;
  totalSubmissions: number;
  gradedSubmissions: number;
  pendingSubmissions: number;
  quizAttemptsCount: number;
  avgPerformancePct: number;
  availableTerms: string[];
  enrollmentTrends: { label: string; count: number }[];
  gradeDistribution: {
    HD: number;
    DI: number;
    CR: number;
    P: number;
    F: number;
  };
  coursePerformance: AdminCoursePerformanceDTO[];
  generatedAt: string;
}

export interface AdminSystemSettingsDTO {
  institutionName: string;
  institutionEmail: string;
  contactNumber: string;
  timezone: string;
  academicYear: string;
  currentSemester: string;
  semesterStartDate: string;
  semesterEndDate: string;
  enrollmentPeriod: string;
  emailNotifications: boolean;
  studentNotifications: boolean;
  instructorNotifications: boolean;
  systemAlerts: boolean;
  passwordPolicy: string;
  sessionTimeout: string;
  twoFactorAuth: boolean;
  loginSecurity: boolean;
  language: string;
  dateFormat: string;
  theme: string;
}

/**
 * WBS 6.1: Fetch live Reports & Analytics metrics directly from Neon PostgreSQL.
 */
export async function getAdminAnalyticsAction(semester?: string): Promise<{
  success: boolean;
  analytics?: AdminAnalyticsDTO;
  error?: string;
}> {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const now = new Date();
    const normalizedSemester = semester?.trim();
    const filterByTerm = Boolean(normalizedSemester && normalizedSemester !== "ALL");

    const [users, allCourses, activeSessionsCount, allEnrollments, quizAttempts] = await Promise.all([
      prisma.user.findMany({ select: { role: true, status: true } }),
      prisma.course.findMany({
        include: {
          instructor: { select: { name: true } },
          enrollments: { select: { id: true } },
          assignments: {
            include: {
              submissions: {
                where: { isLatest: true },
                select: { status: true, score: true, maxScore: true },
              },
            },
          },
          gradeRecords: { select: { score: true, maxScore: true, percentage: true } },
        },
        orderBy: { code: "asc" },
      }),
      prisma.session.count({ where: { expiresAt: { gt: now } } }),
      prisma.enrollment.findMany({
        select: {
          enrolledAt: true,
          course: { select: { term: true, academicYear: true } },
        },
      }),
      prisma.quizAttempt.findMany({
        select: {
          quiz: {
            select: {
              course: { select: { term: true, academicYear: true } },
            },
          },
        },
      }),
    ]);

    const formatTermKey = (term: string, academicYear: number) =>
      term.includes(String(academicYear)) ? term : `${term} ${academicYear}`;

    const availableTerms = Array.from(
      new Set(allCourses.map((c) => formatTermKey(c.term, c.academicYear)))
    );

    const courses = filterByTerm
      ? allCourses.filter((c) => formatTermKey(c.term, c.academicYear) === normalizedSemester)
      : allCourses;

    const filteredEnrollments = filterByTerm
      ? allEnrollments.filter((e) => formatTermKey(e.course.term, e.course.academicYear) === normalizedSemester)
      : allEnrollments;

    const filteredQuizAttemptsCount = filterByTerm
      ? quizAttempts.filter((q) => formatTermKey(q.quiz.course.term, q.quiz.course.academicYear) === normalizedSemester).length
      : quizAttempts.length;

    const totalStudents = users.filter((u) => u.role === "STUDENT").length;
    const totalInstructors = users.filter((u) => u.role === "INSTRUCTOR").length;
    const totalAdmins = users.filter((u) => u.role === "ADMIN").length;
    const activeUsersCount = users.filter((u) => u.status === "ACTIVE").length;
    const activeCourses = courses.filter((c) => c.status === "ACTIVE").length;

    const submissions = courses.flatMap((c) => c.assignments.flatMap((a) => a.submissions));
    const totalSubmissions = submissions.length;
    const gradedSubmissions = submissions.filter(
      (s) => s.status === "GRADED" || s.score !== null
    ).length;
    const pendingSubmissions = Math.max(0, totalSubmissions - gradedSubmissions);

    const grades = courses.flatMap((c) => c.gradeRecords);
    const gradeDistribution = { HD: 0, DI: 0, CR: 0, P: 0, F: 0 };
    const pcts: number[] = [];

    for (const g of grades) {
      const pct =
        g.percentage !== null && g.percentage !== undefined
          ? g.percentage
          : g.maxScore > 0
            ? (g.score / g.maxScore) * 100
            : 0;
      pcts.push(pct);
      if (pct >= 85) gradeDistribution.HD += 1;
      else if (pct >= 75) gradeDistribution.DI += 1;
      else if (pct >= 65) gradeDistribution.CR += 1;
      else if (pct >= 50) gradeDistribution.P += 1;
      else gradeDistribution.F += 1;
    }

    const avgPerformancePct =
      pcts.length > 0
        ? Math.round((pcts.reduce((sum, v) => sum + v, 0) / pcts.length) * 10) / 10
        : 0;

    // Build 12-month enrollment trend ending in current month
    const monthFormatter = new Intl.DateTimeFormat("en-US", { month: "short" });
    const monthBuckets: { key: string; label: string; count: number }[] = [];
    for (let offset = 11; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      monthBuckets.push({ key, label: monthFormatter.format(d), count: 0 });
    }
    const bucketMap = new Map(monthBuckets.map((b) => [b.key, b]));
    for (const enr of filteredEnrollments) {
      const d = new Date(enr.enrolledAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const bucket = bucketMap.get(key);
      if (bucket) bucket.count += 1;
    }

    const coursePerformance: AdminCoursePerformanceDTO[] = courses.map((c) => {
      const allSubs = c.assignments.flatMap((a) => a.submissions);
      const gradedCount = allSubs.filter((s) => s.status === "GRADED" || s.score !== null).length;
      const coursePcts = c.gradeRecords.map((g) =>
        g.percentage !== null && g.percentage !== undefined
          ? g.percentage
          : g.maxScore > 0
            ? (g.score / g.maxScore) * 100
            : 0
      );
      const avgScore =
        coursePcts.length > 0
          ? Math.round((coursePcts.reduce((sum, v) => sum + v, 0) / coursePcts.length) * 10) / 10
          : 0;

      return {
        code: c.code,
        name: c.title,
        faculty: c.faculty,
        instructor: c.instructor?.name || "Unassigned",
        enrolled: c.enrollments.length,
        capacity: c.capacity,
        status: c.status === "ACTIVE" ? "Active" : c.status === "ARCHIVED" ? "Archived" : "Completed",
        term: `${c.term} ${c.academicYear}`,
        avgScore,
        submissionsCount: allSubs.length,
        gradedCount,
      };
    });

    return {
      success: true,
      analytics: {
        totalStudents,
        totalInstructors,
        totalAdmins,
        activeUsersCount,
        activeSessionsCount,
        activeCourses,
        totalEnrollments: filteredEnrollments.length,
        totalSubmissions,
        gradedSubmissions,
        pendingSubmissions,
        quizAttemptsCount: filteredQuizAttemptsCount,
        avgPerformancePct,
        availableTerms,
        enrollmentTrends: monthBuckets.map(({ label, count }) => ({ label, count })),
        gradeDistribution,
        coursePerformance,
        generatedAt: now.toISOString(),
      },
    };
  } catch (err) {
    console.error("[getAdminAnalyticsAction] Error:", err);
    return { success: false, error: "Failed to load analytics from Neon PostgreSQL." };
  }
}

/**
 * WBS 6.1: Load persisted System Settings from Neon PostgreSQL (SystemSetting table).
 */
export async function getAdminSystemSettingsAction(): Promise<{
  success: boolean;
  settings?: AdminSystemSettingsDTO;
  updatedAt?: string;
  error?: string;
}> {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const row = await prisma.systemSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" },
    });

    return {
      success: true,
      updatedAt: row.updatedAt.toISOString(),
      settings: {
        institutionName: row.institutionName,
        institutionEmail: row.institutionEmail,
        contactNumber: row.contactNumber,
        timezone: row.timezone,
        academicYear: row.academicYear,
        currentSemester: row.currentSemester,
        semesterStartDate: row.semesterStartDate
          ? row.semesterStartDate.toISOString().slice(0, 10)
          : "2026-07-06",
        semesterEndDate: row.semesterEndDate
          ? row.semesterEndDate.toISOString().slice(0, 10)
          : "2026-10-23",
        enrollmentPeriod: row.enrollmentPeriod,
        emailNotifications: row.emailNotifications,
        studentNotifications: row.studentNotifications,
        instructorNotifications: row.instructorNotifications,
        systemAlerts: row.systemAlerts,
        passwordPolicy: row.passwordPolicy,
        sessionTimeout: `${row.sessionTimeoutMins} minutes`,
        twoFactorAuth: row.twoFactorAuth,
        loginSecurity: row.loginSecurity,
        language: row.language,
        dateFormat: row.dateFormat,
        theme: row.theme,
      },
    };
  } catch (err) {
    console.error("[getAdminSystemSettingsAction] Error:", err);
    return { success: false, error: "Failed to load system settings from Neon PostgreSQL." };
  }
}

/**
 * WBS 6.1: Persist System Settings directly to Neon PostgreSQL (SystemSetting table).
 */
export async function saveAdminSystemSettingsAction(
  input: AdminSystemSettingsDTO
): Promise<{ success: boolean; updatedAt?: string; error?: string }> {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const parsedMins = parseInt(String(input.sessionTimeout || "60"), 10);
    const sessionTimeoutMins = Number.isFinite(parsedMins) && parsedMins >= 5 ? parsedMins : 60;
    const startDate = input.semesterStartDate ? new Date(input.semesterStartDate) : null;
    const endDate = input.semesterEndDate ? new Date(input.semesterEndDate) : null;

    const saved = await prisma.systemSetting.upsert({
      where: { id: "default" },
      update: {
        institutionName: input.institutionName.trim() || "EduFlex University",
        institutionEmail: input.institutionEmail.trim() || "admin@eduflex.richv.win",
        contactNumber: input.contactNumber.trim(),
        timezone: input.timezone,
        academicYear: input.academicYear,
        currentSemester: input.currentSemester,
        semesterStartDate: startDate && !Number.isNaN(startDate.getTime()) ? startDate : null,
        semesterEndDate: endDate && !Number.isNaN(endDate.getTime()) ? endDate : null,
        enrollmentPeriod: input.enrollmentPeriod,
        emailNotifications: Boolean(input.emailNotifications),
        studentNotifications: Boolean(input.studentNotifications),
        instructorNotifications: Boolean(input.instructorNotifications),
        systemAlerts: Boolean(input.systemAlerts),
        passwordPolicy: input.passwordPolicy,
        sessionTimeoutMins,
        twoFactorAuth: Boolean(input.twoFactorAuth),
        loginSecurity: Boolean(input.loginSecurity),
        language: input.language,
        dateFormat: input.dateFormat,
        theme: input.theme,
      },
      create: {
        id: "default",
        institutionName: input.institutionName.trim() || "EduFlex University",
        institutionEmail: input.institutionEmail.trim() || "admin@eduflex.richv.win",
        contactNumber: input.contactNumber.trim(),
        timezone: input.timezone,
        academicYear: input.academicYear,
        currentSemester: input.currentSemester,
        semesterStartDate: startDate && !Number.isNaN(startDate.getTime()) ? startDate : null,
        semesterEndDate: endDate && !Number.isNaN(endDate.getTime()) ? endDate : null,
        enrollmentPeriod: input.enrollmentPeriod,
        emailNotifications: Boolean(input.emailNotifications),
        studentNotifications: Boolean(input.studentNotifications),
        instructorNotifications: Boolean(input.instructorNotifications),
        systemAlerts: Boolean(input.systemAlerts),
        passwordPolicy: input.passwordPolicy,
        sessionTimeoutMins,
        twoFactorAuth: Boolean(input.twoFactorAuth),
        loginSecurity: Boolean(input.loginSecurity),
        language: input.language,
        dateFormat: input.dateFormat,
        theme: input.theme,
      },
    });

    return { success: true, updatedAt: saved.updatedAt.toISOString() };
  } catch (err) {
    console.error("[saveAdminSystemSettingsAction] Error:", err);
    return { success: false, error: "Failed to save system settings to Neon PostgreSQL." };
  }
}
