"use server";

import { prisma } from "@/lib/prisma";
import { getServerSession } from "./auth";
import { getNeonServerTime } from "./student";
import type { QuizAttemptStatus } from "@prisma/client";

export interface SanitizedQuizQuestion {
  id: string;
  questionNumber: number;
  prompt: string;
  codeSnippet: string | null;
  options: string[];
  points: number;
}

export interface StartQuizResult {
  success: boolean;
  attemptId?: string;
  quizId?: string;
  quizTitle?: string;
  timeLimitMins?: number;
  timeRemainingSecs?: number;
  startedAt?: string;
  questions?: SanitizedQuizQuestion[];
  error?: string;
}

export interface QuizQuestionReviewItem {
  id: string;
  questionNumber: number;
  prompt: string;
  codeSnippet: string | null;
  options: string[];
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  pointsAwarded: number;
  pointsPossible: number;
  explanation: string;
}

export interface SubmitQuizResult {
  success: boolean;
  attemptId?: string;
  score?: number;
  maxScore?: number;
  percentage?: number;
  gradeLabel?: string;
  gradeCode?: "HD" | "DI" | "CR" | "P" | "F";
  feedback?: string;
  timeSpentSecs?: number;
  submittedAt?: string;
  review?: QuizQuestionReviewItem[];
  error?: string;
}

function getKoiGradeDetails(percentage: number): { code: "HD" | "DI" | "CR" | "P" | "F"; label: string } {
  if (percentage >= 85) return { code: "HD", label: "High Distinction (HD)" };
  if (percentage >= 75) return { code: "DI", label: "Distinction (DI)" };
  if (percentage >= 65) return { code: "CR", label: "Credit (CR)" };
  if (percentage >= 50) return { code: "P", label: "Pass (P)" };
  return { code: "F", label: "Fail (F)" };
}

/**
 * Task 3.4 & 3.6: Start or Resume Timed Quiz Attempt
 * - Anchors start time to authoritative Neon DB timestamp
 * - CRITICAL SECURITY (Task 3.6): Sanitizes questions so correctIndex & explanation are NEVER sent to client
 */
export async function startQuizAttemptAction(
  quizSlugOrIdOrInput: string | { quizSlugOrId: string; courseCode?: string; title?: string }
): Promise<StartQuizResult> {
  try {
    const session = await getServerSession();
    if (session?.user.role !== "student") {
      return { success: false, error: "Unauthorized. Please log in as a student to begin quiz." };
    }

    const quizSlugOrId =
      typeof quizSlugOrIdOrInput === "string"
        ? quizSlugOrIdOrInput
        : quizSlugOrIdOrInput.quizSlugOrId;

    const studentId = session.user.id;
    const serverTime = await getNeonServerTime();
    const dbNow = new Date(serverTime.timestampMs);

    // Load only an existing quiz that is published for this student's course.
    const quiz = await prisma.quiz.findFirst({
      where: {
        OR: [
          { slug: quizSlugOrId },
          { id: quizSlugOrId },
        ],
      },
      include: {
        questions: { orderBy: { questionNumber: "asc" } },
        course: { select: { code: true, title: true } },
      },
    });

    if (!quiz || quiz.status !== "PUBLISHED") {
      return { success: false, error: "This quiz is unavailable or has not been published." };
    }

    if (quiz.questions.length === 0) {
      console.error("[startQuizAttemptAction] Published quiz has no questions:", quiz.id);
      return { success: false, error: "This quiz is not configured correctly. Contact your instructor." };
    }

    const sanitizedQuestions: SanitizedQuizQuestion[] = [];
    for (const question of quiz.questions) {
      const options = question.optionsJson;
      if (!Array.isArray(options) || options.length < 2 || !options.every((option) => typeof option === "string")) {
        console.error("[startQuizAttemptAction] Quiz question has invalid options:", question.id);
        return { success: false, error: "This quiz is not configured correctly. Contact your instructor." };
      }
      sanitizedQuestions.push({
        id: question.id,
        questionNumber: question.questionNumber,
        prompt: question.prompt,
        codeSnippet: question.codeSnippet,
        options,
        points: question.points,
      });
    }

    const enrollment = await prisma.enrollment.findFirst({
      where: { studentId, courseId: quiz.courseId, status: "ENROLLED" },
      select: { id: true },
    });
    if (!enrollment) {
      return { success: false, error: "You are not currently enrolled in this quiz's subject." };
    }
    if ((quiz.availableFrom && quiz.availableFrom > dbNow) || quiz.dueDate < dbNow) {
      return { success: false, error: "This quiz is not currently available." };
    }

    // 2. Check for active IN_PROGRESS attempt or previous attempts
    let activeAttempt = await prisma.quizAttempt.findFirst({
      where: {
        quizId: quiz.id,
        studentId,
        status: "IN_PROGRESS",
      },
    });

    if (!activeAttempt) {
      const previousAttemptsCount = await prisma.quizAttempt.count({
        where: {
          quizId: quiz.id,
          studentId,
        },
      });

      if (previousAttemptsCount >= quiz.attemptsAllowed) {
        return {
          success: false,
          error: `Maximum attempts reached (${previousAttemptsCount}/${quiz.attemptsAllowed}). You cannot re-take this quiz.`,
        };
      }

      activeAttempt = await prisma.quizAttempt.create({
        data: {
          quizId: quiz.id,
          studentId,
          attemptNumber: previousAttemptsCount + 1,
          status: "IN_PROGRESS",
          maxScore: quiz.maxScore,
          startedAt: dbNow,
        },
      });
    }

    // 3. Task 3.4 & 3.5: Compute remaining seconds based on Neon DB timestamp
    const elapsedSecs = Math.floor((dbNow.getTime() - activeAttempt.startedAt.getTime()) / 1000);
    const totalSecs = quiz.timeLimitMins * 60;
    const timeRemainingSecs = Math.max(0, totalSecs - elapsedSecs);

    // 4. Task 3.6: SERVER-SIDE ANSWER KEY PROTECTION
    // Strip correctIndex and explanation from questions before sending to client
    return {
      success: true,
      attemptId: activeAttempt.id,
      quizId: quiz.id,
      quizTitle: quiz.title,
      timeLimitMins: quiz.timeLimitMins,
      timeRemainingSecs,
      startedAt: activeAttempt.startedAt.toISOString(),
      questions: sanitizedQuestions,
    };
  } catch (error: any) {
    console.error("[startQuizAttemptAction Error]:", error);
    return { success: false, error: error.message || "Failed to start quiz attempt." };
  }
}

/**
 * Task 3.4 & 3.6: Submit Timed Quiz Attempt & Auto-Score
 * - Evaluates answers against server-only correctIndex
 * - Auto-scores points, percentage, and KOI grade band
 * - Unlocks answers and explanations only after completion
 */
export async function submitQuizAttemptAction(
  attemptId: string,
  answers: { questionId: string; selectedIndex: number }[]
): Promise<SubmitQuizResult> {
  try {
    const session = await getServerSession();
    if (!session || !session.user) {
      return { success: false, error: "Unauthorized. Please log in." };
    }

    const studentId = session.user.id;
    const serverTime = await getNeonServerTime();
    const dbNow = new Date(serverTime.timestampMs);

    const attempt = await prisma.quizAttempt.findUnique({
      where: { id: attemptId },
      include: {
        quiz: {
          include: {
            questions: { orderBy: { questionNumber: "asc" } },
            course: true,
          },
        },
      },
    });

    if (!attempt || attempt.studentId !== studentId) {
      return { success: false, error: "Quiz attempt not found or unauthorized." };
    }

    if (attempt.status === "SUBMITTED") {
      return { success: false, error: "This quiz attempt has already been submitted and finalized." };
    }

    const questions = attempt.quiz.questions;
    const answerMap = new Map(answers.map((a) => [a.questionId, a.selectedIndex]));

    let totalPointsAwarded = 0;
    let totalPossiblePoints = 0;
    const reviewItems: QuizQuestionReviewItem[] = [];

    // Auto-grade each question against authoritative server-only correctIndex
    for (const q of questions) {
      totalPossiblePoints += q.points;
      const studentPick = answerMap.get(q.id) ?? -1;
      const isCorrect = studentPick === q.correctIndex;
      const pointsAwarded = isCorrect ? q.points : 0;
      totalPointsAwarded += pointsAwarded;

      // Upsert student answer in Neon PostgreSQL
      await prisma.quizAttemptAnswer.upsert({
        where: {
          attemptId_questionId: {
            attemptId: attempt.id,
            questionId: q.id,
          },
        },
        update: {
          selectedIndex: studentPick,
          isCorrect,
          pointsAwarded,
        },
        create: {
          attemptId: attempt.id,
          questionId: q.id,
          selectedIndex: studentPick,
          isCorrect,
          pointsAwarded,
        },
      });

      let optionsList: string[] = [];
      if (Array.isArray(q.optionsJson)) {
        optionsList = q.optionsJson as string[];
      }

      reviewItems.push({
        id: q.id,
        questionNumber: q.questionNumber,
        prompt: q.prompt,
        codeSnippet: q.codeSnippet,
        options: optionsList,
        selectedIndex: studentPick,
        correctIndex: q.correctIndex, // Now unlocked for post-submission review
        isCorrect,
        pointsAwarded,
        pointsPossible: q.points,
        explanation: q.explanation || "Demonstrated mastery of unit learning outcome.",
      });
    }

    const percentage = totalPossiblePoints > 0
      ? Math.round((totalPointsAwarded / totalPossiblePoints) * 100 * 10) / 10
      : 0;

    const gradeDetails = getKoiGradeDetails(percentage);
    const timeSpentSecs = Math.max(1, Math.floor((dbNow.getTime() - attempt.startedAt.getTime()) / 1000));

    const feedbackMessage = percentage >= 85
      ? "Outstanding analytical comprehension. Perfect technical execution across all architectural principles."
      : percentage >= 75
      ? "Strong performance. Solid grasp of full-stack Server Actions and connection pooling."
      : percentage >= 50
      ? "Satisfactory completion meeting core learning outcomes."
      : "Further review of architecture specifications and testing guidelines recommended.";

    // Update QuizAttempt to SUBMITTED
    await prisma.quizAttempt.update({
      where: { id: attempt.id },
      data: {
        status: "SUBMITTED",
        score: totalPointsAwarded,
        percentage,
        feedback: `${gradeDetails.label} — ${feedbackMessage}`,
        timeSpentSecs,
        submittedAt: dbNow,
      },
    });

    // Record into GradeRecord in Neon
    await prisma.gradeRecord.create({
      data: {
        studentId,
        courseId: attempt.quiz.courseId,
        quizId: attempt.quiz.id,
        itemTitle: attempt.quiz.title,
        category: "Quiz",
        score: totalPointsAwarded,
        maxScore: totalPossiblePoints,
        percentage,
        gradeLabel: gradeDetails.label,
        feedback: feedbackMessage,
        isReleased: true,
        releasedAt: dbNow,
      },
    }).catch(() => {});

    return {
      success: true,
      attemptId: attempt.id,
      score: totalPointsAwarded,
      maxScore: totalPossiblePoints,
      percentage,
      gradeLabel: gradeDetails.label,
      gradeCode: gradeDetails.code,
      feedback: feedbackMessage,
      timeSpentSecs,
      submittedAt: dbNow.toLocaleDateString("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric",
      }) + " at " + dbNow.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
      }) + " AEST",
      review: reviewItems,
    };
  } catch (error: any) {
    console.error("[submitQuizAttemptAction Error]:", error);
    return { success: false, error: error.message || "Failed to submit quiz attempt." };
  }
}
