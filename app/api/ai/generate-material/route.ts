import { generateText } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/src/actions/auth";
import { extractJsonObject, getAiChatModel, getAiConfig } from "@/src/lib/ai/provider";
import { upsertKnowledgeSource } from "@/src/lib/ai/rag";
import { emitTelemetrySpan } from "@/src/lib/telemetry";

export const maxDuration = 60;

const studyMaterialSchema = z.object({
  title: z.string().describe("Clear title for the study guide or lecture notes"),
  summary: z.string().describe("Concise 2-3 sentence summary shown in the Learning Materials list"),
  tags: z.array(z.string()).min(2).max(5).describe("Short topic tags"),
  studyGuide: z
    .string()
    .describe("Well-structured study guide with key concepts, examples, and review questions"),
});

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

    const body = (await request.json().catch(() => null)) as {
      courseCode?: string;
      topic?: string;
      weekLabel?: string;
      save?: boolean;
      draft?: z.infer<typeof studyMaterialSchema>;
    } | null;

    const courseCode = body?.courseCode?.trim().toUpperCase();
    const weekLabel = body?.weekLabel?.trim() || "Week 5";

    if (!courseCode) {
      return NextResponse.json({ error: "Course code is required." }, { status: 400 });
    }

    const course = await prisma.course.findFirst({
      where: { code: courseCode },
      select: { id: true, code: true, title: true, description: true },
    });

    if (!course) {
      return NextResponse.json({ error: `Course ${courseCode} not found.` }, { status: 404 });
    }

    // Mode 1: Save a previously reviewed draft to Neon LearningMaterial + embed into pgvector
    if (body?.save && body.draft) {
      const parsed = studyMaterialSchema.safeParse(body.draft);
      if (!parsed.success) {
        return NextResponse.json({ error: "Invalid study material payload." }, { status: 400 });
      }
      const d = parsed.data;
      const created = await prisma.learningMaterial.create({
        data: {
          courseId: course.id,
          uploadedById: session.user.id,
          title: d.title.trim(),
          description: `${d.summary.trim()}\n\n${d.studyGuide.trim()}`,
          category: "COURSE_MATERIAL",
          format: "PDF",
          weekLabel,
          sourceLabel: "AI Study Guide",
          tags: d.tags,
          isPublished: true,
        },
      });

      // Automatically embed into pgvector so students can query it via EduFlex AI immediately
      let chunksIndexed = 0;
      try {
        chunksIndexed = await upsertKnowledgeSource({
          sourceType: "MATERIAL",
          sourceId: created.id,
          courseId: course.id,
          visibility: "STUDENT",
          title: `${course.code} Study Guide: ${d.title}`,
          content: `${d.title}\nCourse: ${course.code} - ${course.title}\n${weekLabel}\n\n${d.summary}\n\n${d.studyGuide}`,
        });
      } catch (embedErr) {
        console.error("[generate-material auto-embed warning]:", embedErr);
      }

      return NextResponse.json({
        success: true,
        materialId: created.id,
        chunksIndexed,
      });
    }

    // Mode 2: Generate draft study guide
    const topic = body?.topic?.trim();
    if (!topic) {
      return NextResponse.json({ error: "Topic is required." }, { status: 400 });
    }

    const { text, usage } = await generateText({
      model: getAiChatModel(),
      system:
        'You are an academic study-guide author. Respond ONLY with a single valid JSON object (no markdown fences, no commentary) matching exactly: {"title": string, "summary": string, "tags": string[], "studyGuide": string}.',
      prompt: [
        `Create a concise, practical university study guide for ${course.code} (${course.title}), ${weekLabel}.`,
        `Topic: ${topic}`,
        course.description ? `Course description: ${course.description}` : "",
        `The studyGuide field should contain structured Markdown with: Key Concepts, Practical Example, Common Pitfalls, and 3 Self-Check Review Questions.`,
        `Provide 2 to 5 short tags in the tags array, and a 2-sentence summary in the summary field.`,
      ]
        .filter(Boolean)
        .join("\n\n"),
    });

    let output: z.infer<typeof studyMaterialSchema>;
    try {
      output = studyMaterialSchema.parse(extractJsonObject(text));
    } catch {
      const cleaned = text.trim();
      if (!cleaned) {
        throw new Error("AI returned an empty study guide.");
      }
      output = {
        title: `${course.code} ${weekLabel}: ${topic}`,
        summary: `Structured study guide covering ${topic} for ${course.code} (${course.title}).`,
        tags: [course.code, weekLabel, "Study Guide"],
        studyGuide: cleaned,
      };
    }

    await prisma.aiUsageLog
      .create({
        data: {
          userId: session.user.id,
          role: session.user.role,
          portal: "instructor-material-gen",
          model: config.chatModel,
          promptTokens: usage.inputTokens ?? 0,
          completionTokens: usage.outputTokens ?? 0,
        },
      })
      .catch(() => {});

    await emitTelemetrySpan("ai.generate_material", Date.now() - startedAt, {
      courseCode: course.code,
      model: config.chatModel,
      promptTokens: usage.inputTokens ?? 0,
      completionTokens: usage.outputTokens ?? 0,
    });

    return NextResponse.json({ success: true, courseCode: course.code, weekLabel, draft: output });
  } catch (error) {
    console.error("[api/ai/generate-material error]:", error);
    return NextResponse.json({ error: "Failed to generate study material." }, { status: 500 });
  }
}
