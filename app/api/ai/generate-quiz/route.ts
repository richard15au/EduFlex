import { generateText } from "ai";
import { NextResponse } from "next/server";
import { extractText } from "unpdf";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/src/actions/auth";
import { extractJsonObject, getAiChatModel, getAiConfig } from "@/src/lib/ai/provider";
import { searchKnowledgeBase } from "@/src/lib/ai/rag";
import { emitTelemetrySpan } from "@/src/lib/telemetry";

export const maxDuration = 60;

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB
const MAX_CONTEXT_CHARS = 18_000;

const quizDraftSchema = z.object({
  title: z.string().describe("Concise, academic quiz title"),
  description: z.string().describe("1-2 sentence overview of what the quiz assesses"),
  timeLimitMins: z.number().int().min(5).max(120),
  questions: z
    .array(
      z.object({
        prompt: z.string().describe("Clear multiple-choice question"),
        options: z.array(z.string()).length(4).describe("Exactly 4 answer choices"),
        correctIndex: z.number().int().min(0).max(3).describe("0-based index of the correct choice"),
        explanation: z.string().describe("Brief explanation of why the correct choice is right"),
        points: z.number().int().min(1).max(5).default(1),
      })
    )
    .min(1),
});

async function extractUploadedFileText(file: File): Promise<string> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("Uploaded file must be 8 MB or smaller.");
  }
  const name = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();

  if (name.endsWith(".pdf") || file.type === "application/pdf") {
    const result = await extractText(new Uint8Array(buffer), { mergePages: true });
    const text = Array.isArray(result.text) ? result.text.join("\n") : String(result.text || "");
    return text.trim().slice(0, MAX_CONTEXT_CHARS);
  }

  const decoded = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
  return decoded.trim().slice(0, MAX_CONTEXT_CHARS);
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  try {
    const session = await getServerSession();
    if (!session?.user || (session.user.role !== "instructor" && session.user.role !== "admin")) {
      return NextResponse.json({ error: "Forbidden. Instructor or Admin access required." }, { status: 403 });
    }

    const config = getAiConfig();
    if (!config.configured) {
      return NextResponse.json({ error: "AI_API_KEY is not configured." }, { status: 503 });
    }

    let courseCode = "";
    let topic = "";
    let questionCount = 5;
    let difficulty = "Intermediate";
    let materialIds: string[] = [];
    let uploadedText = "";
    let uploadedFileName = "";

    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      courseCode = String(formData.get("courseCode") || "").trim().toUpperCase();
      topic = String(formData.get("topic") || "").trim();
      questionCount = Math.max(parseInt(String(formData.get("questionCount") || "5"), 10) || 5, 1);
      difficulty = String(formData.get("difficulty") || "Intermediate").trim();
      const rawIds = formData.get("materialIds");
      if (typeof rawIds === "string" && rawIds.trim()) {
        try {
          const parsed = JSON.parse(rawIds);
          if (Array.isArray(parsed)) {
            materialIds = parsed.filter((id): id is string => typeof id === "string" && id.length > 0);
          }
        } catch {
          // ignore malformed materialIds
        }
      }
      const file = formData.get("file");
      if (file instanceof File && file.size > 0) {
        uploadedFileName = file.name;
        uploadedText = await extractUploadedFileText(file);
      }
    } else {
      const body = (await request.json().catch(() => null)) as {
        courseCode?: string;
        topic?: string;
        questionCount?: number;
        difficulty?: string;
        materialIds?: string[];
      } | null;
      courseCode = body?.courseCode?.trim().toUpperCase() || "";
      topic = body?.topic?.trim() || "";
      questionCount = Math.max(parseInt(String(body?.questionCount ?? "5"), 10) || 5, 1);
      difficulty = body?.difficulty?.trim() || "Intermediate";
      if (Array.isArray(body?.materialIds)) {
        materialIds = body.materialIds.filter((id): id is string => typeof id === "string" && id.length > 0);
      }
    }

    if (!courseCode) {
      return NextResponse.json({ error: "Course code is required." }, { status: 400 });
    }
    if (!topic && materialIds.length === 0 && !uploadedText) {
      return NextResponse.json(
        { error: "Provide a topic, select at least one learning material, or upload a file." },
        { status: 400 }
      );
    }

    const course = await prisma.course.findFirst({
      where: { code: courseCode },
      select: { id: true, code: true, title: true, description: true },
    });

    if (!course) {
      return NextResponse.json({ error: `Course ${courseCode} not found.` }, { status: 404 });
    }

    const contextSections: string[] = [];

    // 1. Selected Learning Materials from Neon
    if (materialIds.length > 0) {
      const selectedMaterials = await prisma.learningMaterial.findMany({
        where: { id: { in: materialIds }, courseId: course.id },
        select: { title: true, weekLabel: true, description: true, tags: true },
      });
      if (selectedMaterials.length > 0) {
        const block = selectedMaterials
          .map((m) =>
            [
              `Material: ${m.title}${m.weekLabel ? ` (${m.weekLabel})` : ""}`,
              m.tags.length > 0 ? `Tags: ${m.tags.join(", ")}` : "",
              m.description || "",
            ]
              .filter(Boolean)
              .join("\n")
          )
          .join("\n\n---\n\n");
        contextSections.push(`Selected Course Learning Materials:\n${block.slice(0, MAX_CONTEXT_CHARS)}`);
      }
    }

    // 2. Uploaded file content (PDF / TXT / MD)
    if (uploadedText) {
      contextSections.push(`Uploaded Source File (${uploadedFileName}):\n${uploadedText}`);
    }

    // 3. Fallback to pgvector RAG search if no explicit materials/file were provided
    if (contextSections.length === 0 && topic) {
      try {
        const hits = await searchKnowledgeBase({
          query: `${course.code} ${topic}`,
          role: session.user.role,
          allowedCourseIds: [course.id],
          limit: 4,
        });
        if (hits.length > 0) {
          contextSections.push(
            `Indexed Course Context:\n${hits.map((h) => `[${h.title}]\n${h.content}`).join("\n\n")}`
          );
        }
      } catch {
        // Proceed with course metadata + topic
      }
    }

    const { text, usage } = await generateText({
      model: getAiChatModel(),
      system:
        'You are a university quiz author. Respond ONLY with a single valid JSON object (no markdown fences, no extra text) matching exactly: {"title": string, "description": string, "timeLimitMins": number, "questions": [{"prompt": string, "options": [string, string, string, string], "correctIndex": 0|1|2|3, "explanation": string, "points": number}]}.',
      prompt: [
        `Create a ${difficulty}-level university multiple-choice quiz for course ${course.code} (${course.title}).`,
        topic ? `Topic / Focus: ${topic}` : "Base the questions directly on the provided course materials and/or uploaded document.",
        `Exact number of questions: ${questionCount}.`,
        `Each question must have exactly 4 distinct options, an accurate 0-based correctIndex (0-3), a concise explanation, and points: 1.`,
        course.description ? `Course description: ${course.description}` : "",
        ...contextSections,
      ]
        .filter(Boolean)
        .join("\n\n"),
    });

    const output = quizDraftSchema.parse(extractJsonObject(text));

    await prisma.aiUsageLog
      .create({
        data: {
          userId: session.user.id,
          role: session.user.role,
          portal: "instructor-quiz-gen",
          model: config.chatModel,
          promptTokens: usage.inputTokens ?? 0,
          completionTokens: usage.outputTokens ?? 0,
        },
      })
      .catch(() => {});

    await emitTelemetrySpan("ai.generate_quiz", Date.now() - startedAt, {
      courseCode: course.code,
      questionCount: output.questions.length,
      model: config.chatModel,
      promptTokens: usage.inputTokens ?? 0,
      completionTokens: usage.outputTokens ?? 0,
    });

    return NextResponse.json({ success: true, courseCode: course.code, draft: output });
  } catch (error) {
    console.error("[api/ai/generate-quiz error]:", error);
    const msg = error instanceof Error ? error.message : "Failed to generate quiz draft.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
