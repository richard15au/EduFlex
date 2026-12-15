import { NextResponse } from "next/server";
import { extractText } from "unpdf";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/src/actions/auth";
import { isAiConfigured } from "@/src/lib/ai/provider";
import { upsertKnowledgeSource } from "@/src/lib/ai/rag";
import { emitTelemetrySpan } from "@/src/lib/telemetry";

export const maxDuration = 60;

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(request: Request) {
  const startedAt = Date.now();
  try {
    const session = await getServerSession();
    if (!session?.user || (session.user.role !== "instructor" && session.user.role !== "admin")) {
      return NextResponse.json({ error: "Forbidden. Instructor or Admin access required." }, { status: 403 });
    }

    const formData = await request.formData();
    const courseCode = String(formData.get("courseCode") || "").trim().toUpperCase();
    const title = String(formData.get("title") || "").trim();
    const description = String(formData.get("description") || "").trim();
    const dueDateRaw = String(formData.get("dueDate") || "").trim();
    const maxScore = Math.max(Number(formData.get("maxScore")) || 100, 1);
    const weightPct = Math.min(Math.max(Number(formData.get("weightPct")) || 25, 1), 100);
    const publish = String(formData.get("publish") || "true") === "true";

    if (!courseCode || !title || !description || !dueDateRaw) {
      return NextResponse.json({ error: "Course, title, description, and due date are required." }, { status: 400 });
    }

    const course = await prisma.course.findFirst({
      where: { code: courseCode },
      select: { id: true, code: true, title: true },
    });

    if (!course) {
      return NextResponse.json({ error: `Course ${courseCode} not found.` }, { status: 404 });
    }

    const parsedDate = new Date(dueDateRaw);
    const dueDate = Number.isNaN(parsedDate.getTime())
      ? new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
      : parsedDate;

    let attachmentMeta: { fileName: string; fileSizeBytes: number; mimeType: string } | null = null;
    let extractedFileText = "";

    const file = formData.get("file");
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_FILE_BYTES) {
        return NextResponse.json({ error: "Attachment must be 10 MB or smaller." }, { status: 400 });
      }
      attachmentMeta = {
        fileName: file.name,
        fileSizeBytes: file.size,
        mimeType: file.type || "application/octet-stream",
      };

      try {
        const lower = file.name.toLowerCase();
        const buf = await file.arrayBuffer();
        if (lower.endsWith(".pdf") || file.type === "application/pdf") {
          const res = await extractText(new Uint8Array(buf), { mergePages: true });
          extractedFileText = (Array.isArray(res.text) ? res.text.join("\n") : String(res.text || "")).slice(0, 12_000);
        } else if (lower.endsWith(".txt") || lower.endsWith(".md") || lower.endsWith(".csv")) {
          extractedFileText = new TextDecoder("utf-8", { fatal: false }).decode(buf).slice(0, 12_000);
        }
      } catch {
        // Non-text binary attachment (e.g. .docx / .zip) — metadata still saved cleanly
      }
    }

    const created = await prisma.assignment.create({
      data: {
        courseId: course.id,
        title,
        description,
        type: "ASSESSMENT",
        dueDate,
        maxScore,
        weightPct,
        status: publish ? "PUBLISHED" : "DRAFT",
        instructionsJson: {
          overview: description,
          ...(attachmentMeta ? { attachment: attachmentMeta } : {}),
        },
      },
    });

    if (publish && isAiConfigured()) {
      try {
        await upsertKnowledgeSource({
          sourceType: "ASSIGNMENT",
          sourceId: created.id,
          courseId: course.id,
          visibility: "STUDENT",
          title: `${course.code} Assessment: ${title}`,
          content: [
            `Assessment: ${title}`,
            `Course: ${course.code} - ${course.title}`,
            `Due Date: ${dueDate.toISOString().slice(0, 10)} | Weight: ${weightPct}% | Max Score: ${maxScore}`,
            description,
            attachmentMeta ? `Attached File: ${attachmentMeta.fileName}` : "",
            extractedFileText,
          ]
            .filter(Boolean)
            .join("\n\n"),
        });
      } catch (err) {
        console.error("[api/assessments auto-embed warning]:", err);
      }
    }

    await emitTelemetrySpan("storage.assessment_create", Date.now() - startedAt, {
      courseCode: course.code,
      hasAttachment: Boolean(attachmentMeta),
      sizeBytes: attachmentMeta?.fileSizeBytes ?? 0,
      publish,
    });

    return NextResponse.json({
      success: true,
      assessment: {
        id: created.id,
        courseCode: course.code,
        title: created.title,
        description: created.description ?? "",
        dueDateIso: created.dueDate.toISOString().slice(0, 10),
        maxScore: created.maxScore,
        weightPct: created.weightPct,
        status: publish ? "Published" : "Draft",
        attachmentName: attachmentMeta?.fileName ?? null,
      },
    });
  } catch (error) {
    console.error("[api/assessments error]:", error);
    return NextResponse.json({ error: "Failed to save assessment." }, { status: 500 });
  }
}
