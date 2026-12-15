import { generateText } from "ai";
import { NextResponse } from "next/server";
import { extractText } from "unpdf";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/src/actions/auth";
import { extractJsonObject, getAiChatModel, getAiConfig } from "@/src/lib/ai/provider";
import { searchKnowledgeBase, upsertKnowledgeSource } from "@/src/lib/ai/rag";
import { emitTelemetrySpan } from "@/src/lib/telemetry";

export const maxDuration = 60;

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_CONTEXT_CHARS = 18_000;

const assessmentDraftSchema = z.object({
  title: z.string().min(3),
  description: z.string().min(10),
  tasks: z.array(z.string()).min(2).max(10),
  rubric: z
    .array(
      z.object({
        criterion: z.string(),
        weightPct: z.number().min(1).max(100),
        description: z.string(),
      })
    )
    .min(2)
    .max(8),
  acceptedFormats: z.array(z.string()).min(1).max(5).default([".PDF", ".ZIP"]),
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

  return new TextDecoder("utf-8", { fatal: false }).decode(buffer).trim().slice(0, MAX_CONTEXT_CHARS);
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

    const contentType = request.headers.get("content-type") || "";

    // Mode 1: Save reviewed assessment draft to Neon + auto-embed into pgvector
    if (contentType.includes("application/json")) {
      const body = (await request.json().catch(() => null)) as {
        save?: boolean;
        courseCode?: string;
        dueDate?: string;
        weightPct?: number;
        maxScore?: number;
        draft?: z.infer<typeof assessmentDraftSchema>;
      } | null;

      if (body?.save && body.draft && body.courseCode) {
        const parsed = assessmentDraftSchema.safeParse(body.draft);
        if (!parsed.success) {
          return NextResponse.json({ error: "Invalid assessment payload." }, { status: 400 });
        }
        const course = await prisma.course.findFirst({
          where: { code: body.courseCode.trim().toUpperCase() },
          select: { id: true, code: true, title: true },
        });
        if (!course) {
          return NextResponse.json({ error: `Course ${body.courseCode} not found.` }, { status: 404 });
        }

        const d = parsed.data;
        const parsedDate = body.dueDate ? new Date(body.dueDate) : null;
        const dueDate =
          parsedDate && !Number.isNaN(parsedDate.getTime())
            ? parsedDate
            : new Date(Date.now() + 21 * 24 * 60 * 60 * 1000);
        const weightPct = Math.min(Math.max(Number(body.weightPct) || 25, 1), 100);
        const maxScore = Math.max(Number(body.maxScore) || 100, 1);

        const created = await prisma.assignment.create({
          data: {
            courseId: course.id,
            title: d.title.trim(),
            description: d.description.trim(),
            type: "ASSESSMENT",
            dueDate,
            maxScore,
            weightPct,
            acceptedFormats: d.acceptedFormats,
            instructionsJson: {
              overview: d.description.trim(),
              tasks: d.tasks,
              rubric: d.rubric,
            },
            status: "PUBLISHED",
          },
        });

        let chunksIndexed = 0;
        try {
          const fullText = [
            `Assessment: ${d.title}`,
            `Course: ${course.code} - ${course.title}`,
            `Due Date: ${dueDate.toISOString().slice(0, 10)} | Weight: ${weightPct}% | Max Score: ${maxScore}`,
            `Overview: ${d.description}`,
            `Tasks:\n${d.tasks.map((t, i) => `${i + 1}. ${t}`).join("\n")}`,
            `Rubric:\n${d.rubric.map((r) => `- ${r.criterion} (${r.weightPct}%): ${r.description}`).join("\n")}`,
          ].join("\n\n");

          chunksIndexed = await upsertKnowledgeSource({
            sourceType: "ASSIGNMENT",
            sourceId: created.id,
            courseId: course.id,
            visibility: "STUDENT",
            title: `${course.code} Assessment: ${d.title}`,
            content: fullText,
          });
        } catch (embedErr) {
          console.error("[generate-assessment auto-embed warning]:", embedErr);
        }

        return NextResponse.json({
          success: true,
          assessment: {
            id: created.id,
            courseCode: course.code,
            title: created.title,
            description: created.description ?? "",
            dueDateIso: created.dueDate.toISOString().slice(0, 10),
            weightPct: created.weightPct,
            maxScore: created.maxScore,
            chunksIndexed,
          },
        });
      }
    }

    // Mode 2: Generate Assessment Draft from materials / uploaded file / topic
    const formData = await request.formData();
    const courseCode = String(formData.get("courseCode") || "").trim().toUpperCase();
    const topic = String(formData.get("topic") || "").trim();
    const weightPct = Math.min(Math.max(Number(formData.get("weightPct")) || 25, 1), 100);
    const rawIds = formData.get("materialIds");
    let materialIds: string[] = [];
    if (typeof rawIds === "string" && rawIds.trim()) {
      try {
        const parsed = JSON.parse(rawIds);
        if (Array.isArray(parsed)) {
          materialIds = parsed.filter((id): id is string => typeof id === "string" && id.length > 0);
        }
      } catch {
        // ignore
      }
    }

    let uploadedText = "";
    let uploadedFileName = "";
    const file = formData.get("file");
    if (file instanceof File && file.size > 0) {
      uploadedFileName = file.name;
      uploadedText = await extractUploadedFileText(file);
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
    if (materialIds.length > 0) {
      const selected = await prisma.learningMaterial.findMany({
        where: { id: { in: materialIds }, courseId: course.id },
        select: { title: true, weekLabel: true, description: true },
      });
      if (selected.length > 0) {
        const block = selected
          .map((m) => `${m.title}${m.weekLabel ? ` (${m.weekLabel})` : ""}\n${m.description || ""}`)
          .join("\n\n---\n\n");
        contextSections.push(`Selected Course Learning Materials:\n${block.slice(0, MAX_CONTEXT_CHARS)}`);
      }
    }
    if (uploadedText) {
      contextSections.push(`Uploaded Source File (${uploadedFileName}):\n${uploadedText}`);
    }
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
        // continue cleanly
      }
    }

    const { text, usage } = await generateText({
      model: getAiChatModel(),
      system:
        'You are a university assessment designer. Respond ONLY with a single valid JSON object (no markdown fences, no commentary) matching exactly: {"title": string, "description": string, "tasks": string[], "rubric": [{"criterion": string, "weightPct": number, "description": string}], "acceptedFormats": string[]}.',
      prompt: [
        `Design a practical university Assessment brief for ${course.code} (${course.title}) worth ${weightPct}% of the final grade.`,
        topic ? `Topic / Focus: ${topic}` : "Base the assessment directly on the provided course materials and/or uploaded document.",
        `Include: a clear title, a 2-3 sentence overview description, 4-6 numbered student deliverable tasks in "tasks", a grading rubric with 4 criteria whose weightPct values sum to 100, and acceptedFormats (e.g. [".PDF", ".ZIP"]).`,
        course.description ? `Course description: ${course.description}` : "",
        ...contextSections,
      ]
        .filter(Boolean)
        .join("\n\n"),
    });

    const output = assessmentDraftSchema.parse(extractJsonObject(text));

    await prisma.aiUsageLog
      .create({
        data: {
          userId: session.user.id,
          role: session.user.role,
          portal: "instructor-assessment-gen",
          model: config.chatModel,
          promptTokens: usage.inputTokens ?? 0,
          completionTokens: usage.outputTokens ?? 0,
        },
      })
      .catch(() => {});

    await emitTelemetrySpan("ai.generate_assessment", Date.now() - startedAt, {
      courseCode: course.code,
      model: config.chatModel,
      promptTokens: usage.inputTokens ?? 0,
      completionTokens: usage.outputTokens ?? 0,
    });

    return NextResponse.json({ success: true, courseCode: course.code, draft: output });
  } catch (error) {
    console.error("[api/ai/generate-assessment error]:", error);
    const msg = error instanceof Error ? error.message : "Failed to generate assessment.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
