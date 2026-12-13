import { randomUUID } from "node:crypto";
import { embed, embedMany } from "ai";
import { prisma } from "@/lib/prisma";
import { getAiEmbeddingModel } from "./provider";

export type KnowledgeSourceType = "COURSE" | "MATERIAL" | "ASSIGNMENT" | "ANNOUNCEMENT";
export type KnowledgeVisibility = "STUDENT" | "INSTRUCTOR" | "ADMIN";

export interface KnowledgeSearchHit {
  id: string;
  sourceType: string;
  sourceId: string;
  courseId: string | null;
  title: string;
  content: string;
  similarity: number;
}

/**
 * Splits long text into overlapping chunks suitable for embedding.
 */
export function chunkText(text: string, maxChars = 1200, overlap = 150): string[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + maxChars, normalized.length);
    if (end < normalized.length) {
      const lastBreak = Math.max(
        normalized.lastIndexOf("\n\n", end),
        normalized.lastIndexOf(". ", end),
        normalized.lastIndexOf(" ", end)
      );
      if (lastBreak > start + Math.floor(maxChars * 0.5)) {
        end = lastBreak + 1;
      }
    }
    const piece = normalized.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= normalized.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

function toVectorLiteral(values: number[]): string {
  for (const v of values) {
    if (!Number.isFinite(v)) {
      throw new Error("Embedding vector contains a non-finite number.");
    }
  }
  return `[${values.join(",")}]`;
}

/**
 * Embeds and upserts all chunks for a single EduFlex record.
 */
export async function upsertKnowledgeSource(input: {
  sourceType: KnowledgeSourceType;
  sourceId: string;
  courseId?: string | null;
  visibility?: KnowledgeVisibility;
  title: string;
  content: string;
}): Promise<number> {
  const chunks = chunkText(input.content);
  const visibility = input.visibility ?? "STUDENT";
  const courseId = input.courseId ?? null;

  // Remove stale chunks for this source first
  await prisma.$executeRaw`
    DELETE FROM "KnowledgeChunk"
    WHERE "sourceType" = ${input.sourceType} AND "sourceId" = ${input.sourceId}
  `;

  if (chunks.length === 0) return 0;

  const { embeddings } = await embedMany({
    model: getAiEmbeddingModel(),
    values: chunks.map((c) => `${input.title}\n\n${c}`),
  });

  for (let i = 0; i < chunks.length; i++) {
    const id = randomUUID();
    const vec = toVectorLiteral(embeddings[i]);
    await prisma.$executeRaw`
      INSERT INTO "KnowledgeChunk" (
        "id", "sourceType", "sourceId", "chunkIndex", "courseId", "visibility", "title", "content", "embedding", "updatedAt"
      )
      VALUES (
        ${id}, ${input.sourceType}, ${input.sourceId}, ${i}, ${courseId}, ${visibility}, ${input.title}, ${chunks[i]}, ${vec}::vector, NOW()
      )
    `;
  }

  return chunks.length;
}

/**
 * Semantic cosine-similarity search in Neon pgvector with strict RBAC filtering.
 */
export async function searchKnowledgeBase(input: {
  query: string;
  role: "student" | "instructor" | "admin";
  allowedCourseIds: string[];
  limit?: number;
}): Promise<KnowledgeSearchHit[]> {
  const topK = Math.min(Math.max(input.limit ?? 5, 1), 10);
  const { embedding } = await embed({
    model: getAiEmbeddingModel(),
    value: input.query,
  });
  const queryVec = toVectorLiteral(embedding);

  if (input.role === "admin") {
    return prisma.$queryRaw<KnowledgeSearchHit[]>`
      SELECT
        "id",
        "sourceType",
        "sourceId",
        "courseId",
        "title",
        "content",
        1 - ("embedding" <=> ${queryVec}::vector) AS "similarity"
      FROM "KnowledgeChunk"
      WHERE "embedding" IS NOT NULL
      ORDER BY "embedding" <=> ${queryVec}::vector
      LIMIT ${topK}
    `;
  }

  const allowedVisibilities =
    input.role === "instructor" ? ["STUDENT", "INSTRUCTOR"] : ["STUDENT"];

  // Non-admins can see global (courseId IS NULL) chunks + chunks belonging to their allowed courses
  return prisma.$queryRaw<KnowledgeSearchHit[]>`
    SELECT
      "id",
      "sourceType",
      "sourceId",
      "courseId",
      "title",
      "content",
      1 - ("embedding" <=> ${queryVec}::vector) AS "similarity"
    FROM "KnowledgeChunk"
    WHERE "embedding" IS NOT NULL
      AND "visibility" = ANY(${allowedVisibilities}::text[])
      AND ("courseId" IS NULL OR "courseId" = ANY(${input.allowedCourseIds}::text[]))
    ORDER BY "embedding" <=> ${queryVec}::vector
    LIMIT ${topK}
  `;
}

/**
 * Re-indexes all published Courses, LearningMaterials, Assignments, and Announcements into pgvector.
 */
export async function reindexAllEduFlexKnowledge(): Promise<{
  courses: number;
  materials: number;
  assignments: number;
  announcements: number;
  totalChunks: number;
}> {
  const [courses, materials, assignments, announcements] = await Promise.all([
    prisma.course.findMany({
      include: { instructor: { select: { name: true, email: true } } },
    }),
    prisma.learningMaterial.findMany({
      where: { isPublished: true },
      include: { course: { select: { code: true, title: true } } },
    }),
    prisma.assignment.findMany({
      where: { status: "PUBLISHED" },
      include: { course: { select: { code: true, title: true } } },
    }),
    prisma.announcement.findMany({
      where: { status: "PUBLISHED" },
      include: { course: { select: { code: true, title: true } } },
    }),
  ]);

  let totalChunks = 0;

  for (const c of courses) {
    const text = [
      `Course: ${c.code} - ${c.title}`,
      `Faculty: ${c.faculty} | Term: ${c.term} (${c.academicYear}) | Status: ${c.status}`,
      c.instructor ? `Instructor: ${c.instructor.name} (${c.instructor.email})` : "",
      c.description ? `Description: ${c.description}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    totalChunks += await upsertKnowledgeSource({
      sourceType: "COURSE",
      sourceId: c.id,
      courseId: c.id,
      visibility: "STUDENT",
      title: `${c.code}: ${c.title}`,
      content: text,
    });
  }

  for (const m of materials) {
    const text = [
      `Learning Material: ${m.title}`,
      `Course: ${m.course.code} - ${m.course.title}`,
      m.weekLabel ? `Week: ${m.weekLabel}` : "",
      `Category: ${m.category} | Format: ${m.format}`,
      m.tags.length > 0 ? `Tags: ${m.tags.join(", ")}` : "",
      m.description ? `Description: ${m.description}` : "",
      m.externalUrl ? `Resource URL: ${m.externalUrl}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    totalChunks += await upsertKnowledgeSource({
      sourceType: "MATERIAL",
      sourceId: m.id,
      courseId: m.courseId,
      visibility: "STUDENT",
      title: `${m.course.code} Material: ${m.title}`,
      content: text,
    });
  }

  for (const a of assignments) {
    const text = [
      `Assignment: ${a.title}`,
      `Course: ${a.course.code} - ${a.course.title}`,
      `Type: ${a.type} | Due Date: ${a.dueDate.toISOString().slice(0, 10)} | Weight: ${a.weightPct}% | Max Score: ${a.maxScore}`,
      a.description ? `Description: ${a.description}` : "",
      a.instructionsJson
        ? `Instructions: ${
            Array.isArray(a.instructionsJson)
              ? a.instructionsJson.map((item) => String(item)).join(" ")
              : String(a.instructionsJson)
          }`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    totalChunks += await upsertKnowledgeSource({
      sourceType: "ASSIGNMENT",
      sourceId: a.id,
      courseId: a.courseId,
      visibility: "STUDENT",
      title: `${a.course.code} Assignment: ${a.title}`,
      content: text,
    });
  }

  for (const ann of announcements) {
    const visibility: KnowledgeVisibility =
      ann.audience === "INSTRUCTORS" ? "INSTRUCTOR" : "STUDENT";

    const text = [
      `Announcement: ${ann.title}`,
      ann.course ? `Course: ${ann.course.code} - ${ann.course.title}` : "Audience: Institution-wide",
      `Author: ${ann.authorName} (${ann.authorRole}) | Published: ${ann.publishedAt.toISOString().slice(0, 10)}`,
      ann.body,
    ]
      .filter(Boolean)
      .join("\n");

    totalChunks += await upsertKnowledgeSource({
      sourceType: "ANNOUNCEMENT",
      sourceId: ann.id,
      courseId: ann.courseId,
      visibility,
      title: ann.title,
      content: text,
    });
  }

  return {
    courses: courses.length,
    materials: materials.length,
    assignments: assignments.length,
    announcements: announcements.length,
    totalChunks,
  };
}
