"use server";

import { prisma } from "@/lib/prisma";
import { readStudentGradeReport, type GradeReport } from "@/src/lib/student-grade-report";
import { courseResources, type MaterialCourse } from "@/src/lib/student-materials";
import { getServerSession } from "@/src/actions/auth";

export interface StudentDashboardStats {
  enrolledCoursesCount: number;
  assignmentsDueCount: number;
  quizzesUpcomingCount: number;
  learningMaterialsCount: number;
}

export interface StudentCourseSummary {
  id: string;
  code: string;
  title: string;
  faculty: string;
  term: string;
  academicYear: number;
  progressPct: number;
  status: "Active" | "Completed";
  finalGrade: string | null;
  finalScore: number | null;
  completedAt: string | null;
  iconColor: string;
  bgColor: string;
  instructorName: string;
  instructorEmail?: string;
  assignmentsCount: number;
  quizzesCount: number;
  materialsCount: number;
}

export interface StudentDeadlineItem {
  id: string;
  title: string;
  courseCode: string;
  courseTitle: string;
  dueDate: string;
  isUrgent: boolean;
  isOverdue: boolean;
  path: string;
  type: "assignment" | "quiz";
  submitted: boolean;
  score?: number | null;
  maxScore?: number;
}

export interface StudentQuizSummary {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  availableFrom: string | null;
  timeLimitMins: number;
  attemptsAllowed: number;
  attemptsUsed: number;
  attemptStatus: "IN_PROGRESS" | "SUBMITTED" | "EXPIRED" | null;
  score: number | null;
  maxScore: number;
  percentage: number | null;
  submittedAt: string | null;
  feedback: string | null;
  weightPct: number;
  questionCount: number;
}

export interface StudentQuizCourse {
  code: string;
  title: string;
  term: string;
  iconColor: string;
  status: "Active" | "Completed";
  quizzes: StudentQuizSummary[];
}

export interface StudentGradeItem {
  id: string;
  courseCode: string;
  courseTitle: string;
  itemTitle: string;
  category: string;
  score: number;
  maxScore: number;
  percentage: number;
  weightPct?: number | null;
  gradeLabel?: string | null;
  feedback?: string | null;
  releasedAt: string;
}

export interface StudentAnnouncementItem {
  id: string;
  code?: string | null;
  title: string;
  body: string;
  authorName: string;
  authorRole?: string | null;
  courseCode?: string | null;
  isImportant: boolean;
  publishedAt: string;
  isRead: boolean;
}

export interface ServerTimeInfo {
  iso: string;
  timestampMs: number;
  formattedDate: string;
  formattedTime: string;
  dayOfWeek: string;
  timezone: string;
}

export interface StudentDashboardResponse {
  success: boolean;
  student?: {
    id: string;
    externalId: string | null;
    name: string;
    email: string;
    program?: string | null;
  };
  stats?: StudentDashboardStats;
  courses?: StudentCourseSummary[];
  deadlines?: StudentDeadlineItem[];
  recentGrades?: StudentGradeItem[];
  announcements?: StudentAnnouncementItem[];
  serverTime?: ServerTimeInfo;
  error?: string;
}

/**
 * Task 3.5: Fetch authoritative database timestamp directly from Neon PostgreSQL (SELECT NOW())
 */
export async function getNeonServerTime(): Promise<ServerTimeInfo> {
  let dbNow = new Date();
  try {
    const dbTimeRows = await prisma.$queryRaw<{ now: Date }[]>`SELECT NOW() as now`;
    if (dbTimeRows && dbTimeRows.length > 0 && dbTimeRows[0].now) {
      dbNow = new Date(dbTimeRows[0].now);
    }
  } catch {
    // Fallback to runtime server timestamp if queryRaw is unavailable
    dbNow = new Date();
  }

  return {
    iso: dbNow.toISOString(),
    timestampMs: dbNow.getTime(),
    dayOfWeek: dbNow.toLocaleDateString("en-AU", { weekday: "long", timeZone: "Australia/Sydney" }),
    formattedDate: dbNow.toLocaleDateString("en-AU", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Australia/Sydney",
    }),
    formattedTime: dbNow.toLocaleTimeString("en-AU", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: "Australia/Sydney",
    }),
    timezone: "AEST/AEDT (Sydney, Australia)",
  };
}

/**
 * Server Action: Retrieve aggregated dashboard data for the authenticated student.
 * Query runs directly against Neon PostgreSQL with compile-time Prisma safety.
 */
export async function getStudentDashboardData(): Promise<StudentDashboardResponse> {
  try {
    const session = await getServerSession();
    if (!session || !session.user) {
      return { success: false, error: "Unauthorized. Please log in." };
    }

    const studentId = session.user.id;

    // 1. Fetch this student's active and completed enrollments.
    const enrollments = await prisma.enrollment.findMany({
      where: {
        studentId,
        status: { in: ["ENROLLED", "COMPLETED"] },
      },
      include: {
        course: {
          include: {
            instructor: {
              select: { name: true, email: true },
            },
            _count: {
              select: {
                assignments: { where: { status: "PUBLISHED" } },
                quizzes: { where: { status: "PUBLISHED" } },
                materials: { where: { isPublished: true } },
              },
            },
          },
        },
      },
      orderBy: [{ semester: "desc" }, { course: { code: "asc" } }],
    });

    const enrolledCourseIds = enrollments.map((e) => e.courseId);
    const activeCourseIds = enrollments
      .filter((enrollment) => enrollment.status === "ENROLLED")
      .map((enrollment) => enrollment.courseId);

    // Use enrollment and course records as the source of truth.
    const courses: StudentCourseSummary[] = enrollments.map((e) => {
      return {
        id: e.course.id,
        code: e.course.code,
        title: e.course.title,
        faculty: e.course.faculty,
        term: e.semester || e.course.term,
        academicYear: e.course.academicYear,
        progressPct: e.progressPct,
        status: e.status === "COMPLETED" ? "Completed" : "Active",
        finalGrade: e.finalGrade,
        finalScore: e.finalScore === null ? null : Number(e.finalScore),
        completedAt: e.completedAt?.toISOString() ?? null,
        iconColor: e.course.iconColor,
        bgColor: e.course.bgColor,
        instructorName: e.course.instructor?.name || "Instructor not assigned",
        instructorEmail: e.course.instructor?.email,
        assignmentsCount: e.course._count.assignments,
        quizzesCount: e.course._count.quizzes,
        materialsCount: e.course._count.materials,
      };
    });

    // 2. Fetch upcoming assignments with student's latest submission
    const now = new Date();
    const upcomingAssignments = await prisma.assignment.findMany({
      where: {
        courseId: { in: activeCourseIds },
        status: "PUBLISHED",
      },
      include: {
        course: { select: { code: true, title: true } },
        submissions: {
          where: { studentId, isLatest: true },
          select: { id: true, status: true, score: true, maxScore: true },
        },
      },
      orderBy: { dueDate: "asc" },
      take: 8,
    });

    // 3. Fetch upcoming quizzes with student's attempts
    const upcomingQuizzes = await prisma.quiz.findMany({
      where: {
        courseId: { in: activeCourseIds },
        status: "PUBLISHED",
      },
      include: {
        course: { select: { code: true, title: true } },
        attempts: {
          where: { studentId },
          orderBy: { attemptNumber: "desc" },
          select: { id: true, status: true, score: true, maxScore: true },
        },
      },
      orderBy: { dueDate: "asc" },
      take: 5,
    });

    // Keep only actionable upcoming or overdue work in the deadline feed.
    const deadlines: StudentDeadlineItem[] = [
      ...upcomingAssignments.map((a) => {
        const sub = a.submissions[0];
        return {
          id: a.id,
          title: a.title,
          courseCode: a.course.code,
          courseTitle: a.course.title,
          dueDate: a.dueDate.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" }),
          isUrgent: a.dueDate >= now && a.dueDate.getTime() - now.getTime() <= 7 * 24 * 60 * 60 * 1000,
          isOverdue: a.dueDate < now && (!sub || sub.status === "RETURNED"),
          path: `#tab=assignments/detail/${encodeURIComponent(a.id)}`,
          type: "assignment" as const,
          submitted: Boolean(sub && sub.status !== "RETURNED"),
          score: sub?.score,
          maxScore: sub?.maxScore ?? a.maxScore,
        };
      }),
      ...upcomingQuizzes.map((q) => {
        const att = q.attempts[0];
        return {
          id: q.id,
          title: q.title,
          courseCode: q.course.code,
          courseTitle: q.course.title,
          dueDate: q.dueDate.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" }),
          isUrgent: q.dueDate >= now && q.dueDate.getTime() - now.getTime() <= 7 * 24 * 60 * 60 * 1000,
          isOverdue: q.dueDate < now && (!att || att.status !== "SUBMITTED"),
          path: `#tab=quizzes/detail/${encodeURIComponent(q.id)}`,
          type: "quiz" as const,
          submitted: Boolean(att && att.status === "SUBMITTED"),
          score: att?.score,
          maxScore: att?.maxScore ?? q.maxScore,
        };
      }),
    ].filter((item) => !item.submitted)
      .sort((a, b) => a.isOverdue === b.isOverdue
        ? Date.parse(a.dueDate) - Date.parse(b.dueDate)
        : a.isOverdue ? -1 : 1);

    // 4. Fetch released grades
    const gradesRecords = await prisma.gradeRecord.findMany({
      where: {
        studentId,
        isReleased: true,
      },
      include: {
        course: { select: { code: true, title: true } },
      },
      orderBy: { releasedAt: "desc" },
    });

    const recentGrades: StudentGradeItem[] = gradesRecords.map((g) => ({
      id: g.id,
      courseCode: g.course.code,
      courseTitle: g.course.title,
      itemTitle: g.itemTitle,
      category: g.category,
      score: g.score,
      maxScore: g.maxScore,
      percentage: g.percentage ?? Math.round((g.score / g.maxScore) * 100),
      weightPct: g.weightPct,
      gradeLabel: g.gradeLabel,
      feedback: g.feedback,
      releasedAt: g.releasedAt.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }),
    }));

    // 5. Fetch announcements
    const announcementReads = await prisma.announcementRead.findMany({
      where: { userId: studentId },
      select: { announcementId: true },
    });
    const readIds = new Set(announcementReads.map((r) => r.announcementId));

    const announcementsRaw = await prisma.announcement.findMany({
      where: {
        status: "PUBLISHED",
        OR: [
          { audience: "ALL_USERS" },
          { audience: "STUDENTS" },
          { courseId: { in: enrolledCourseIds } },
        ],
      },
      include: {
        course: { select: { code: true } },
      },
      orderBy: { publishedAt: "desc" },
      take: 6,
    });

    const announcements: StudentAnnouncementItem[] = announcementsRaw.map((a) => ({
      id: a.id,
      code: a.code,
      title: a.title,
      body: a.body,
      authorName: a.authorName,
      authorRole: a.authorRole,
      courseCode: a.course?.code,
      isImportant: a.isImportant,
      publishedAt: a.publishedAt.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }),
      isRead: readIds.has(a.id),
    }));

    // Total learning materials
    const [materialsCount, assignmentsDueCount, quizzesUpcomingCount] = await Promise.all([
      prisma.learningMaterial.count({
        where: { courseId: { in: activeCourseIds }, isPublished: true, publishedAt: { lte: now } },
      }),
      prisma.assignment.count({
        where: {
          courseId: { in: activeCourseIds }, status: "PUBLISHED", dueDate: { gte: now },
          OR: [
            { submissions: { none: { studentId, isLatest: true } } },
            { submissions: { some: { studentId, isLatest: true, status: "RETURNED" } } },
          ],
        },
      }),
      prisma.quiz.count({
        where: {
          courseId: { in: activeCourseIds }, status: "PUBLISHED", dueDate: { gte: now },
          attempts: { none: { studentId } },
        },
      }),
    ]);

    const activeCoursesCount = courses.filter((c) => c.status === "Active").length;

    const stats: StudentDashboardStats = {
      enrolledCoursesCount: activeCoursesCount,
      assignmentsDueCount,
      quizzesUpcomingCount,
      learningMaterialsCount: materialsCount,
    };

    // 6. Task 3.5: Authoritative database timestamp directly from Neon PostgreSQL
    const serverTime = await getNeonServerTime();

    return {
      success: true,
      student: {
        id: session.user.id,
        externalId: session.user.externalId,
        name: session.user.name,
        email: session.user.email,
        program: session.user.program || "Bachelor of Information Technology",
      },
      stats,
      courses,
      deadlines,
      recentGrades,
      announcements,
      serverTime,
    };
  } catch (error) {
    console.error("[getStudentDashboardData error]:", error);
    return {
      success: false,
      error: "Failed to load student dashboard from database.",
    };
  }
}

/**
 * Server Action: Fetch detailed courses list (Active + Completed) for MyCoursesPage.
 */
export async function getStudentCourses() {
  try {
    const session = await getServerSession();
    if (!session || !session.user) {
      return { success: false, error: "Unauthorized" };
    }

    const studentId = session.user.id;

    const enrollments = await prisma.enrollment.findMany({
      where: { studentId },
      include: {
        course: {
          include: {
            instructor: { select: { name: true, email: true, department: true } },
          },
        },
      },
      orderBy: { course: { code: "asc" } },
    });

    const active = enrollments.filter((e) => e.status === "ENROLLED");
    const completed = enrollments.filter((e) => e.status === "COMPLETED");

    return {
      success: true,
      active: active.map((e) => ({
        code: e.course.code,
        title: e.course.title,
        term: e.semester || e.course.term,
        school: e.course.faculty,
        pct: e.progressPct,
        bgColor: e.course.bgColor,
        accentColor: e.course.iconColor,
        instructor: e.course.instructor?.name || "Instructor not assigned",
        status: "Active" as const,
        description: e.course.description,
        modulesJson: e.course.modulesJson,
      })),
      completed: completed.map((e) => ({
        code: e.course.code,
        title: e.course.title,
        term: e.semester || e.course.term,
        school: e.course.faculty,
        pct: 100,
        bgColor: e.course.bgColor,
        accentColor: e.course.iconColor,
        instructor: e.course.instructor?.name || "Instructor not assigned",
        status: "Completed" as const,
        grade: e.finalGrade || null,
        finalScore: e.finalScore === null ? null : `${e.finalScore}%`,
        completionDate: e.completedAt?.toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }) || null,
      })),
    };
  } catch (error) {
    console.error("[getStudentCourses error]:", error);
    return { success: false, error: "Failed to load courses." };
  }
}

export async function getStudentQuizzes(): Promise<
  { success: true; courses: StudentQuizCourse[] } | { success: false; error: string }
> {
  try {
    const session = await getServerSession();
    if (session?.user.role !== "student") {
      return { success: false, error: "Sign in with your student account to view quizzes." };
    }

    const now = new Date();
    const enrollments = await prisma.enrollment.findMany({
      where: { studentId: session.user.id, status: { in: ["ENROLLED", "COMPLETED"] } },
      orderBy: [{ semester: "desc" }, { course: { code: "asc" } }],
      select: {
        semester: true,
        status: true,
        course: {
          select: {
            code: true, title: true, term: true, iconColor: true,
            quizzes: {
              where: { status: "PUBLISHED" },
              orderBy: [{ dueDate: "asc" }, { title: "asc" }],
              select: {
                id: true, title: true, description: true, dueDate: true, availableFrom: true,
                timeLimitMins: true, attemptsAllowed: true, weightPct: true, maxScore: true,
                _count: { select: { questions: true } },
                attempts: {
                  where: { studentId: session.user.id },
                  orderBy: { attemptNumber: "desc" },
                  select: { status: true, score: true, maxScore: true, percentage: true, submittedAt: true, feedback: true },
                },
              },
            },
          },
        },
      },
    });

    return {
      success: true,
      courses: enrollments.map(({ semester, course }) => ({
        code: course.code,
        title: course.title,
        term: semester || course.term,
        iconColor: course.iconColor,
        status: enrollments.some((entry) => entry.course.code === course.code && entry.status === "ENROLLED")
          ? "Active" as const : "Completed" as const,
        quizzes: course.quizzes.map((quiz) => {
          const latest = quiz.attempts[0];
          return {
            id: quiz.id,
            title: quiz.title,
            description: quiz.description ?? "",
            dueDate: quiz.dueDate.toISOString(),
            availableFrom: quiz.availableFrom?.toISOString() ?? null,
            timeLimitMins: quiz.timeLimitMins,
            attemptsAllowed: quiz.attemptsAllowed,
            attemptsUsed: quiz.attempts.length,
            attemptStatus: latest?.status ?? null,
            score: latest?.score ?? null,
            maxScore: latest?.maxScore ?? quiz.maxScore,
            percentage: latest?.percentage ?? null,
            submittedAt: latest?.submittedAt?.toISOString() ?? null,
            feedback: latest?.feedback ?? null,
            weightPct: quiz.weightPct,
            questionCount: quiz._count.questions,
          };
        }),
      })),
    };
  } catch (error) {
    console.error("[getStudentQuizzes error]:", error);
    return { success: false, error: "Your quizzes could not be loaded." };
  }
}

/**
 * Server Action: Fetch full syllabus, materials, assignments and progress for a single course.
 */
export async function getCourseDetails(courseCode: string) {
  try {
    const session = await getServerSession();
    if (!session || !session.user) {
      return { success: false, error: "Unauthorized" };
    }

    const code = courseCode.trim().toUpperCase();
    const course = await prisma.course.findUnique({
      where: { code },
      include: {
        instructor: { select: { name: true, email: true, department: true, avatarUrl: true } },
        assignments: {
          where: { status: "PUBLISHED" },
          orderBy: { dueDate: "asc" },
          include: {
            submissions: {
              where: { studentId: session.user.id, isLatest: true },
            },
          },
        },
        quizzes: {
          where: { status: "PUBLISHED" },
          orderBy: { dueDate: "asc" },
          include: {
            attempts: {
              where: { studentId: session.user.id },
            },
          },
        },
        materials: {
          where: { isPublished: true },
          orderBy: { createdAt: "asc" },
        },
        enrollments: {
          where: { studentId: session.user.id },
        },
      },
    });

    if (!course) {
      return { success: false, error: "Course not found." };
    }

    const enrollment = course.enrollments[0];

    return {
      success: true,
      course: {
        id: course.id,
        code: course.code,
        title: course.title,
        faculty: course.faculty,
        term: course.term,
        academicYear: course.academicYear,
        description: course.description,
        modulesJson: course.modulesJson,
        iconColor: course.iconColor,
        bgColor: course.bgColor,
        instructor: course.instructor,
        progressPct: enrollment?.progressPct ?? 0,
        enrollmentStatus: enrollment?.status ?? "ENROLLED",
        assignments: course.assignments.map((a) => ({
          id: a.id,
          slug: a.slug,
          title: a.title,
          description: a.description,
          dueDate: a.dueDate.toISOString(),
          maxScore: a.maxScore,
          weightPct: a.weightPct,
          acceptedFormats: a.acceptedFormats,
          maxFileSizeMb: a.maxFileSizeMb,
          namingConvention: a.namingConvention,
          allowResubmissions: a.allowResubmissions,
          type: a.type,
          instructionsJson: a.instructionsJson,
          submission: a.submissions[0] || null,
        })),
        quizzes: course.quizzes.map((q) => ({
          id: q.id,
          slug: q.slug,
          title: q.title,
          dueDate: q.dueDate.toISOString(),
          timeLimitMins: q.timeLimitMins,
          maxScore: q.maxScore,
          weightPct: q.weightPct,
          attempt: q.attempts[0] || null,
        })),
        materials: course.materials.map((m) => ({
          id: m.id,
          title: m.title,
          description: m.description,
          category: m.category,
          format: m.format,
          weekLabel: m.weekLabel,
          fileSizeLabel: m.fileSizeLabel,
          externalUrl: m.externalUrl,
        })),
      },
    };
  } catch (error) {
    console.error("[getCourseDetails error]:", error);
    return { success: false, error: "Failed to load course details." };
  }
}

export async function getStudentGrades(): Promise<
  { success: true; report: GradeReport } | { success: false; error: string }
> {
  try {
    const session = await getServerSession();
    if (session?.user.role !== "student") {
      return { success: false, error: "Sign in with your student account to view your grades." };
    }
    return { success: true, report: await readStudentGradeReport(prisma, session.user.id) };
  } catch (error) {
    console.error("[getStudentGrades error]:", error);
    return { success: false, error: "Your grades could not be loaded." };
  }
}

/**
 * Server Action: Fetch learning materials for student's enrolled courses.
 */
export async function getStudentMaterials(courseCode?: string): Promise<
  { success: true; courses: MaterialCourse[] } | { success: false; error: string }
> {
  try {
    const session = await getServerSession();
    if (session?.user.role !== "student") {
      return { success: false, error: "Sign in with your student account to view learning materials." };
    }
    const courses = await prisma.course.findMany({
      where: {
        enrollments: { some: { studentId: session.user.id, status: "ENROLLED" } },
        ...(courseCode ? { code: courseCode.trim().toUpperCase() } : {}),
      },
      select: {
        code: true, title: true, modulesJson: true,
        assignments: {
          where: { status: "PUBLISHED" },
          orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
          select: { id: true, slug: true, title: true, description: true },
        },
        materials: {
          where: { isPublished: true, publishedAt: { lte: new Date() } },
          orderBy: { title: "asc" },
          select: {
            id: true, title: true, description: true, format: true, weekLabel: true,
            externalUrl: true, fileName: true, fileSizeLabel: true, tags: true,
          },
        },
      },
      orderBy: { code: "asc" },
    });
    return { success: true, courses: courses.map(course => ({
      code: course.code, title: course.title, resources: courseResources(course),
    })) };
  } catch (error) {
    console.error("[getStudentMaterials error]:", error);
    return { success: false, error: "Your learning materials could not be loaded." };
  }
}

/**
 * Server Action: Fetch announcements and mark an announcement as read.
 */
export async function getStudentAnnouncements() {
  try {
    const session = await getServerSession();
    if (!session || !session.user) {
      return { success: false, error: "Unauthorized" };
    }

    const studentId = session.user.id;
    const enrollments = await prisma.enrollment.findMany({
      where: { studentId, status: "ENROLLED" },
      select: { courseId: true },
    });
    const courseIds = enrollments.map((e) => e.courseId);

    const reads = await prisma.announcementRead.findMany({
      where: { userId: studentId },
      select: { announcementId: true },
    });
    const readSet = new Set(reads.map((r) => r.announcementId));

    const list = await prisma.announcement.findMany({
      where: {
        status: "PUBLISHED",
        OR: [
          { audience: "ALL_USERS" },
          { audience: "STUDENTS" },
          { courseId: { in: courseIds } },
        ],
      },
      include: {
        course: { select: { code: true, title: true } },
      },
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
        authorRole: a.authorRole || "Faculty",
        courseCode: a.course?.code,
        courseTitle: a.course?.title,
        isImportant: a.isImportant,
        publishedAt: a.publishedAt.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }),
        isRead: readSet.has(a.id),
      })),
    };
  } catch (error) {
    console.error("[getStudentAnnouncements error]:", error);
    return { success: false, error: "Failed to load announcements." };
  }
}

/**
 * Server Action: Mark an announcement as read for the current student.
 */
export async function markAnnouncementAsRead(announcementId: string) {
  try {
    const session = await getServerSession();
    if (!session || !session.user) {
      return { success: false, error: "Unauthorized" };
    }

    await prisma.announcementRead.upsert({
      where: {
        announcementId_userId: {
          announcementId,
          userId: session.user.id,
        },
      },
      update: { readAt: new Date() },
      create: {
        announcementId,
        userId: session.user.id,
        readAt: new Date(),
      },
    });

    return { success: true };
  } catch (error) {
    console.error("[markAnnouncementAsRead error]:", error);
    return { success: false, error: "Failed to mark announcement as read." };
  }
}

export interface StudentMessageItemDTO {
  id: string;
  from: "me" | "them";
  text: string;
  time: string;
}

export interface StudentConversationDTO {
  id: string;
  sender: string;
  role: string;
  initials: string;
  initialsColor: string;
  lastMsg: string;
  time: string;
  unread: number;
  messages: StudentMessageItemDTO[];
}

/**
 * Server Action: Load Neon PostgreSQL conversation threads for the authenticated student.
 */
export async function getStudentConversationsAction(): Promise<{
  success: boolean;
  conversations?: StudentConversationDTO[];
  error?: string;
}> {
  try {
    const session = await getServerSession();
    if (!session || !session.user) {
      return { success: false, error: "Unauthorized" };
    }

    const userId = session.user.id;
    const convs = await prisma.conversation.findMany({
      where: {
        participants: {
          some: { userId },
        },
      },
      include: {
        course: { select: { code: true } },
        participants: {
          include: {
            user: { select: { id: true, name: true, role: true, department: true } },
          },
        },
        messages: {
          orderBy: { createdAt: "asc" },
          include: {
            sender: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { lastMessageAt: "desc" },
    });

    const palette = ["#1a3a9e", "#0f766e", "#4338ca", "#b45309", "#0369a1"];

    const formatted: StudentConversationDTO[] = convs.map((c, idx) => {
      const meParticipant = c.participants.find((p) => p.userId === userId);
      const otherParticipant = c.participants.find((p) => p.userId !== userId)?.user;
      const senderName = otherParticipant?.name || c.title || "Course Staff";
      const initials = senderName
        .split(" ")
        .map((n) => n[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();
      const roleLabel =
        otherParticipant?.role === "INSTRUCTOR"
          ? `${c.course?.code ? `${c.course.code} ` : ""}Instructor`
          : otherParticipant?.role === "ADMIN"
            ? "University Administration"
            : "Peer / Support";

      const lastReadAt = meParticipant?.lastReadAt;
      const unread = c.messages.filter(
        (m) => m.senderId !== userId && (!lastReadAt || m.createdAt > lastReadAt)
      ).length;

      const lastMessage = c.messages[c.messages.length - 1];
      const timeLabel = (lastMessage?.createdAt ?? c.lastMessageAt).toLocaleTimeString("en-AU", {
        hour: "2-digit",
        minute: "2-digit",
      });

      return {
        id: c.id,
        sender: senderName,
        role: roleLabel,
        initials,
        initialsColor: palette[idx % palette.length],
        lastMsg: lastMessage?.body || c.title || "No messages yet",
        time: timeLabel,
        unread,
        messages: c.messages.map((m) => ({
          id: m.id,
          from: m.senderId === userId ? "me" : "them",
          text: m.body,
          time: m.createdAt.toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit" }),
        })),
      };
    });

    return { success: true, conversations: formatted };
  } catch (error) {
    console.error("[getStudentConversationsAction error]:", error);
    return { success: false, error: "Failed to load conversations." };
  }
}

/**
 * Server Action: Send a message in an existing conversation the student participates in.
 */
export async function sendStudentMessageAction(input: {
  conversationId: string;
  body: string;
}): Promise<{ success: boolean; message?: StudentMessageItemDTO; error?: string }> {
  try {
    const session = await getServerSession();
    if (!session || !session.user) {
      return { success: false, error: "Unauthorized" };
    }

    const trimmed = input.body.trim();
    if (!trimmed) {
      return { success: false, error: "Message body cannot be empty." };
    }

    const participant = await prisma.conversationParticipant.findUnique({
      where: {
        conversationId_userId: {
          conversationId: input.conversationId,
          userId: session.user.id,
        },
      },
    });
    if (!participant) {
      return { success: false, error: "Forbidden: Not a participant of this conversation." };
    }

    const now = new Date();
    const created = await prisma.$transaction(async (tx) => {
      const msg = await tx.message.create({
        data: {
          conversationId: input.conversationId,
          senderId: session.user.id,
          body: trimmed,
          createdAt: now,
        },
      });
      await tx.conversation.update({
        where: { id: input.conversationId },
        data: { lastMessageAt: now },
      });
      await tx.conversationParticipant.update({
        where: { id: participant.id },
        data: { lastReadAt: now },
      });
      return msg;
    });

    return {
      success: true,
      message: {
        id: created.id,
        from: "me",
        text: created.body,
        time: created.createdAt.toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit" }),
      },
    };
  } catch (error) {
    console.error("[sendStudentMessageAction error]:", error);
    return { success: false, error: "Failed to send message." };
  }
}

/**
 * Server Action: Mark a student conversation as read.
 */
export async function markStudentConversationReadAction(conversationId: string): Promise<{
  success: boolean;
}> {
  try {
    const session = await getServerSession();
    if (!session || !session.user) {
      return { success: false };
    }
    await prisma.conversationParticipant.updateMany({
      where: {
        conversationId,
        userId: session.user.id,
      },
      data: { lastReadAt: new Date() },
    });
    return { success: true };
  } catch {
    return { success: false };
  }
}
