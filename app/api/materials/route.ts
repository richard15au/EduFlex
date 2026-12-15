import { NextResponse } from "next/server";
import { extractText } from "unpdf";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/src/actions/auth";
import { isAiConfigured } from "@/src/lib/ai/provider";
import { upsertKnowledgeSource } from "@/src/lib/ai/rag";
import { uploadObjectToPrimaryStorage } from "@/src/lib/object-storage";
import { emitTelemetrySpan } from "@/src/lib/telemetry";

export const maxDuration = 60;

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB (note: Vercel Hobby request body limit is 4.5 MB)

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  try {
    const session = await getServerSession();
    if (!session?.user || (session.user.role !== "instructor" && session.user.role !== "admin")) {
      return NextResponse.json({ error: "Forbidden. Instructor or Admin access required." }, { status: 403 });
    }

    const formData = await request.formData();
    const title = String(formData.get("title") || "").trim();
    const courseCode = String(formData.get("courseCode") || "").trim().toUpperCase();
    const typeRaw = String(formData.get("type") || "Document");
    const type: "Slides" | "Document" | "Video" =
      typeRaw === "Slides" || typeRaw === "Video" ? typeRaw : "Document";
    const weekRaw = String(formData.get("week") || "general");
    const week = weekRaw === "general" ? null : parseInt(weekRaw, 10) || null;
    const description = String(formData.get("description") || "").trim();

    if (!title || !courseCode) {
      return NextResponse.json({ error: "Material title and course are required." }, { status: 400 });
    }

    const course = await prisma.course.findFirst({
      where: { code: courseCode },
      select: { id: true, code: true, title: true },
    });

    if (!course) {
      return NextResponse.json({ error: `Course ${courseCode} not found.` }, { status: 404 });
    }

    let fileName: string | null = null;
    let fileSizeBytes: number | null = null;
    let fileSizeLabel = "1.0 KB";
    let mimeType: string | null = null;
    let storageKey: string | null = null;
    let extractedText = "";

    const file = formData.get("file");
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_FILE_BYTES) {
        return NextResponse.json({ error: "File must be 15 MB or smaller." }, { status: 400 });
      }
      fileName = file.name;
      fileSizeBytes = file.size;
      fileSizeLabel = formatFileSize(file.size);
      mimeType = file.type || "application/octet-stream";

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const key = `material-${Date.now()}-${safeName}`;

      const stored = await uploadObjectToPrimaryStorage({
        key,
        body: buffer,
        contentType: mimeType,
        metadata: {
          courseCode: course.code,
          uploadedBy: session.user.id,
        },
      });
      storageKey = stored.storageKey;

      // Best-effort text extraction for PDF / TXT / MD so EduFlex AI can search it
      try {
        const lower = file.name.toLowerCase();
        if (lower.endsWith(".pdf") || mimeType === "application/pdf") {
          const parsed = await extractText(new Uint8Array(arrayBuffer), { mergePages: true });
          extractedText = (Array.isArray(parsed.text) ? parsed.text.join("\n") : String(parsed.text || "")).slice(0, 18_000);
        } else if (lower.endsWith(".txt") || lower.endsWith(".md") || lower.endsWith(".csv")) {
          extractedText = new TextDecoder("utf-8", { fatal: false }).decode(arrayBuffer).slice(0, 18_000);
        }
      } catch {
        // Binary file (e.g. PPTX / DOCX / MP4 / ZIP) — still uploaded cleanly to R2
      }
    }

    const format =
      type === "Video" ? "VIDEO" : type === "Slides" ? "POWERPOINT" : "PDF";

    const created = await prisma.learningMaterial.create({
      data: {
        courseId: course.id,
        uploadedById: session.user.id,
        title,
        description: description || `Course resource for ${course.code}.`,
        category: type === "Video" ? "CLASS_RECORDING" : "COURSE_MATERIAL",
        format,
        weekLabel: week ? `Week ${week}` : null,
        fileName,
        fileSizeBytes,
        fileSizeLabel,
        mimeType,
        storageKey,
        isPublished: true,
      },
    });

    if (isAiConfigured()) {
      try {
        await upsertKnowledgeSource({
          sourceType: "MATERIAL",
          sourceId: created.id,
          courseId: course.id,
          visibility: "STUDENT",
          title: `${course.code} Material: ${title}`,
          content: [
            `Learning Material: ${title}`,
            `Course: ${course.code} - ${course.title}`,
            week ? `Week ${week}` : "",
            description,
            fileName ? `Attached File: ${fileName}` : "",
            extractedText,
          ]
            .filter(Boolean)
            .join("\n\n"),
        });
      } catch (err) {
        console.error("[api/materials auto-embed warning]:", err);
      }
    }

    await emitTelemetrySpan("storage.material_upload", Date.now() - startedAt, {
      courseCode: course.code,
      hasFile: Boolean(storageKey),
      sizeBytes: fileSizeBytes ?? 0,
      type,
    });

    return NextResponse.json({
      success: true,
      material: {
        id: created.id,
        title: created.title,
        courseCode: course.code,
        courseTitle: course.title,
        type,
        category: type === "Video" ? "Lecture" : "Tutorial",
        week,
        size: fileSizeLabel,
        date: created.publishedAt.toLocaleDateString("en-AU", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
        description: created.description ?? "",
        fileName: created.fileName,
        storageKey: created.storageKey,
      },
    });
  } catch (error) {
    console.error("[api/materials POST error]:", error);
    return NextResponse.json({ error: "Failed to upload learning material." }, { status: 500 });
  }
}
