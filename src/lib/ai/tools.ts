import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import type { AuthUser } from "@/src/actions/auth";
import { searchKnowledgeBase } from "./rag";

async function getAllowedCourseIds(user: AuthUser): Promise<string[]> {
  if (user.role === "admin") return [];
  if (user.role === "instructor") {
    const courses = await prisma.course.findMany({
      where: { instructorId: user.id },
      select: { id: true },
    });
    return courses.map((c) => c.id);
  }
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId: user.id, status: { in: ["ENROLLED", "COMPLETED"] } },
    select: { courseId: true },
  });
  return enrollments.map((e) => e.courseId);
}

export function buildSystemPrompt(user: AuthUser, portal: string): string {
  const roleLabel =
    user.role === "admin"
      ? "University Administrator"
      : user.role === "instructor"
        ? "Course Instructor"
        : "Student";

  const base = [
    `You are EduFlex AI, an academic assistant embedded in the EduFlex LMS (${portal} portal).`,
    `Current signed-in user: ${user.name} (${roleLabel}).`,
    `Always use your tools to fetch real EduFlex data instead of guessing dates, grades, metrics, or course policies.`,
    `Never invent grades, student records, or deadlines. If a tool returns no data, state that clearly.`,
    `Whenever a tool returns an \`href\` (like \`#tab=assignments/detail/...\`), ALWAYS format the item title as a clickable Markdown link, e.g. [Assessment 2](#tab=assignments/detail/...), so the user can jump straight to it.`,
    `Prefer clean, scannable bullet lists over wide Markdown tables so responses fit neatly in the chat drawer.`,
  ];

  if (user.role === "student") {
    base.push(
      `Help the student understand course materials, track deadlines, review grades, and study effectively. Never reveal quiz answer keys or other students' data.`
    );
  } else if (user.role === "instructor") {
    base.push(
      `Help the instructor analyze course performance, draft quizzes (with clear options, correct answer index, and explanations), create study guides/materials, and write clear announcements.`
    );
  } else {
    base.push(
      `Help the administrator monitor live Neon platform metrics, review pending approval queues, look up users/courses, and draft institution-wide announcements.`
    );
  }

  return base.join("\n");
}

export async function buildToolsForUser(user: AuthUser): Promise<ToolSet> {
  const allowedCourseIds = await getAllowedCourseIds(user);

  const searchCourseKnowledge = tool({
    description:
      "Search indexed EduFlex courses, learning materials, assignment briefs, and announcements by semantic meaning using Neon pgvector.",
    inputSchema: z.object({
      query: z.string().min(2).describe("The search query or topic to look up"),
      limit: z.number().int().min(1).max(8).optional().describe("Max chunks to return (default 5)"),
    }),
    execute: async ({ query, limit }) => {
      const hits = await searchKnowledgeBase({
        query,
        role: user.role,
        allowedCourseIds,
        limit: limit ?? 5,
      });
      if (hits.length === 0) {
        return {
          found: false,
          message:
            "No matching indexed knowledge chunks found yet. (An admin may need to run the Knowledge Base re-index.)",
          results: [],
        };
      }
      return {
        found: true,
        results: hits.map((h) => ({
          sourceType: h.sourceType,
          title: h.title,
          href:
            h.sourceType === "ASSIGNMENT"
              ? `#tab=assignments/detail/${encodeURIComponent(h.sourceId)}`
              : h.sourceType === "MATERIAL"
                ? "#tab=materials"
                : h.sourceType === "COURSE"
                  ? "#tab=courses"
                  : "#tab=dashboard",
          similarity: Number(Number(h.similarity).toFixed(3)),
          content: h.content,
        })),
      };
    },
  });

  if (user.role === "student") {
    return {
      searchCourseKnowledge,
      getMyUpcomingDeadlines: tool({
        description: "Get the logged-in student's upcoming and overdue assignments and quizzes from Neon.",
        inputSchema: z.object({
          includeCompleted: z.boolean().optional().describe("Include already submitted items"),
        }),
        execute: async ({ includeCompleted }) => {
          const [assignments, quizzes] = await Promise.all([
            prisma.assignment.findMany({
              where: { courseId: { in: allowedCourseIds }, status: "PUBLISHED" },
              include: {
                course: { select: { code: true, title: true } },
                submissions: {
                  where: { studentId: user.id, isLatest: true },
                  select: { status: true, score: true, maxScore: true },
                },
              },
              orderBy: { dueDate: "asc" },
              take: 15,
            }),
            prisma.quiz.findMany({
              where: { courseId: { in: allowedCourseIds }, status: "PUBLISHED" },
              include: {
                course: { select: { code: true, title: true } },
                attempts: {
                  where: { studentId: user.id },
                  orderBy: { attemptNumber: "desc" },
                  select: { status: true, score: true, maxScore: true },
                  take: 1,
                },
              },
              orderBy: { dueDate: "asc" },
              take: 15,
            }),
          ]);

          const items = [
            ...assignments.map((a) => ({
              type: "assignment",
              courseCode: a.course.code,
              title: a.title,
              href: `#tab=assignments/detail/${encodeURIComponent(a.id)}`,
              dueDate: a.dueDate.toISOString().slice(0, 10),
              weightPct: a.weightPct,
              submitted: Boolean(a.submissions[0] && a.submissions[0].status !== "RETURNED"),
              status: a.submissions[0]?.status ?? "NOT_SUBMITTED",
            })),
            ...quizzes.map((q) => ({
              type: "quiz",
              courseCode: q.course.code,
              title: q.title,
              href: `#tab=quizzes/detail/${encodeURIComponent(q.id)}`,
              dueDate: q.dueDate.toISOString().slice(0, 10),
              weightPct: q.weightPct,
              submitted: q.attempts[0]?.status === "SUBMITTED",
              status: q.attempts[0]?.status ?? "NOT_STARTED",
            })),
          ].filter((item) => includeCompleted || !item.submitted);

          return { count: items.length, deadlines: items };
        },
      }),
      getMyGradesAndFeedback: tool({
        description: "Get the logged-in student's released grades and instructor feedback.",
        inputSchema: z.object({
          courseCode: z.string().optional().describe("Optional course code filter, e.g. ICT301"),
        }),
        execute: async ({ courseCode }) => {
          const grades = await prisma.gradeRecord.findMany({
            where: {
              studentId: user.id,
              isReleased: true,
              ...(courseCode ? { course: { code: courseCode.toUpperCase() } } : {}),
            },
            include: { course: { select: { code: true, title: true } } },
            orderBy: { releasedAt: "desc" },
            take: 25,
          });
          return {
            count: grades.length,
            href: "#tab=grades",
            grades: grades.map((g) => ({
              courseCode: g.course.code,
              itemTitle: g.itemTitle,
              score: g.score,
              maxScore: g.maxScore,
              percentage: g.percentage ?? Math.round((g.score / g.maxScore) * 100),
              gradeLabel: g.gradeLabel,
              feedback: g.feedback,
              href: "#tab=grades",
            })),
          };
        },
      }),
    };
  }

  if (user.role === "instructor") {
    return {
      searchCourseKnowledge,
      getCoursePerformanceInsights: tool({
        description:
          "Get live Neon analytics for the instructor's courses: enrollments, pending submissions, and average grades.",
        inputSchema: z.object({
          courseCode: z.string().optional().describe("Optional course code, e.g. ICT301"),
        }),
        execute: async ({ courseCode }) => {
          const courseWhere = {
            instructorId: user.id,
            ...(courseCode ? { code: courseCode.toUpperCase() } : {}),
          };
          const [courses, pendingCount, grades] = await Promise.all([
            prisma.course.findMany({
              where: courseWhere,
              select: {
                code: true,
                title: true,
                term: true,
                _count: { select: { enrollments: true, assignments: true, quizzes: true, materials: true } },
              },
            }),
            prisma.assignmentSubmission.count({
              where: {
                isLatest: true,
                score: null,
                status: { in: ["SUBMITTED", "RESUBMITTED"] },
                assignment: { course: courseWhere },
              },
            }),
            prisma.gradeRecord.findMany({
              where: { course: courseWhere },
              select: { percentage: true, gradeLabel: true, course: { select: { code: true } } },
            }),
          ]);

          const avgPct =
            grades.length > 0
              ? Number(
                  (
                    grades.reduce((acc, g) => acc + (g.percentage ?? 0), 0) / grades.length
                  ).toFixed(1)
                )
              : null;

          return {
            courses: courses.map((c) => ({
              code: c.code,
              title: c.title,
              term: c.term,
              enrollments: c._count.enrollments,
              assignments: c._count.assignments,
              quizzes: c._count.quizzes,
              materials: c._count.materials,
            })),
            pendingSubmissionsToGrade: pendingCount,
            gradedRecordsCount: grades.length,
            averagePercentage: avgPct,
          };
        },
      }),
      listMyCoursesForAuthoring: tool({
        description: "List the instructor's courses and existing materials/quizzes as context before drafting a quiz or study guide.",
        inputSchema: z.object({}),
        execute: async () => {
          const courses = await prisma.course.findMany({
            where: { instructorId: user.id },
            select: {
              id: true,
              code: true,
              title: true,
              term: true,
              quizzes: { select: { title: true, dueDate: true }, take: 10 },
              materials: { select: { title: true, weekLabel: true }, take: 15 },
            },
          });
          return { courses };
        },
      }),
    };
  }

  // Admin tools
  return {
    searchCourseKnowledge,
    getPlatformAnalytics: tool({
      description:
        "Get live platform-wide metrics AND per-course enrollment/assignment/quiz/material counts across all courses.",
      inputSchema: z.object({}),
      execute: async () => {
        const [
          studentCount,
          instructorCount,
          courses,
          enrollmentCount,
          pendingApprovals,
          knowledgeChunks,
          aiRequestsToday,
        ] = await Promise.all([
          prisma.user.count({ where: { role: "STUDENT" } }),
          prisma.user.count({ where: { role: "INSTRUCTOR" } }),
          prisma.course.findMany({
            include: {
              instructor: { select: { name: true } },
              enrollments: { select: { status: true } },
              _count: { select: { assignments: true, quizzes: true, materials: true } },
            },
            orderBy: { code: "desc" },
          }),
          prisma.enrollment.count(),
          prisma.approvalRequest.count({ where: { status: "PENDING" } }),
          prisma.knowledgeChunk.count(),
          prisma.aiUsageLog.count({
            where: { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
          }),
        ]);
        return {
          href: "#tab=reports",
          students: studentCount,
          instructors: instructorCount,
          coursesCount: courses.length,
          totalEnrollments: enrollmentCount,
          pendingApprovals,
          indexedKnowledgeChunks: knowledgeChunks,
          aiRequestsLast24h: aiRequestsToday,
          courses: courses.map((c) => ({
            code: c.code,
            title: c.title,
            term: c.term,
            status: c.status,
            instructorName: c.instructor?.name ?? "Unassigned",
            totalEnrollments: c.enrollments.length,
            activeEnrolled: c.enrollments.filter((e) => e.status === "ENROLLED").length,
            completedEnrolled: c.enrollments.filter((e) => e.status === "COMPLETED").length,
            assignments: c._count.assignments,
            quizzes: c._count.quizzes,
            materials: c._count.materials,
            href: "#tab=courses",
          })),
        };
      },
    }),
    getCourseRoster: tool({
      description: "Get exact enrolled student count and student roster for a specific course code (e.g. ICT302).",
      inputSchema: z.object({
        courseCode: z.string().min(2).describe("Course code such as ICT302 or ICT301"),
      }),
      execute: async ({ courseCode }) => {
        const course = await prisma.course.findFirst({
          where: { code: { equals: courseCode.trim(), mode: "insensitive" } },
          include: {
            instructor: { select: { name: true, email: true } },
            enrollments: {
              include: { student: { select: { name: true, email: true, externalId: true } } },
              orderBy: { enrolledAt: "desc" },
            },
          },
        });
        if (!course) {
          return { found: false, message: `Course ${courseCode} not found.` };
        }
        return {
          found: true,
          href: "#tab=enrollment",
          code: course.code,
          title: course.title,
          term: course.term,
          instructor: course.instructor?.name ?? "Unassigned",
          totalEnrollments: course.enrollments.length,
          activeEnrolled: course.enrollments.filter((e) => e.status === "ENROLLED").length,
          completedEnrolled: course.enrollments.filter((e) => e.status === "COMPLETED").length,
          students: course.enrollments.map((e) => ({
            name: e.student.name,
            email: e.student.email,
            studentId: e.student.externalId,
            status: e.status,
            progressPct: e.progressPct,
          })),
        };
      },
    }),
    listPendingApprovals: tool({
      description: "List pending administrator approval requests (registrations, late enrollments, overrides).",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(20).optional(),
      }),
      execute: async ({ limit }) => {
        const approvals = await prisma.approvalRequest.findMany({
          where: { status: "PENDING" },
          include: {
            requester: { select: { name: true, email: true, role: true } },
          },
          orderBy: { submittedAt: "desc" },
          take: limit ?? 10,
        });
        return {
          count: approvals.length,
          href: "#tab=enrollment",
          approvals: approvals.map((a) => ({
            id: a.id,
            referenceCode: a.referenceCode,
            type: a.type,
            actionLabel: a.actionLabel,
            requesterName: a.requester.name,
            requesterEmail: a.requester.email,
            requestedRole: a.requestedRole,
            notes: a.notes,
            submittedAt: a.submittedAt.toISOString().slice(0, 10),
          })),
        };
      },
    }),
    searchUsersAndCourses: tool({
      description: "Search EduFlex users or courses by name, email, or course code, including enrollment counts.",
      inputSchema: z.object({
        query: z.string().min(2).describe("Name, email, or course code to search"),
      }),
      execute: async ({ query }) => {
        const [users, courses] = await Promise.all([
          prisma.user.findMany({
            where: {
              OR: [
                { name: { contains: query, mode: "insensitive" } },
                { email: { contains: query, mode: "insensitive" } },
              ],
            },
            select: {
              name: true,
              email: true,
              role: true,
              status: true,
              enrollments: { select: { status: true, course: { select: { code: true } } } },
            },
            take: 10,
          }),
          prisma.course.findMany({
            where: {
              OR: [
                { code: { contains: query, mode: "insensitive" } },
                { title: { contains: query, mode: "insensitive" } },
              ],
            },
            select: {
              code: true,
              title: true,
              term: true,
              status: true,
              instructor: { select: { name: true } },
              _count: { select: { enrollments: true, assignments: true, quizzes: true, materials: true } },
            },
            take: 10,
          }),
        ]);
        return {
          users: users.map((u) => ({
            name: u.name,
            email: u.email,
            role: u.role,
            status: u.status,
            enrolledCourses: u.enrollments.map((e) => `${e.course.code} (${e.status})`),
            href: "#tab=users",
          })),
          courses: courses.map((c) => ({
            code: c.code,
            title: c.title,
            term: c.term,
            status: c.status,
            instructor: c.instructor?.name ?? "Unassigned",
            enrolledCount: c._count.enrollments,
            assignmentsCount: c._count.assignments,
            quizzesCount: c._count.quizzes,
            materialsCount: c._count.materials,
            href: "#tab=courses",
          })),
        };
      },
    }),
  };
}
