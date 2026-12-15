import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/src/actions/auth";
import { getAiConfig } from "@/src/lib/ai/provider";
import { reindexAllEduFlexKnowledge } from "@/src/lib/ai/rag";
import { emitTelemetrySpan } from "@/src/lib/telemetry";

export const maxDuration = 60;

export async function GET() {
  const session = await getServerSession();
  if (!session?.user || session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden. Admin access required." }, { status: 403 });
  }

  const config = getAiConfig();
  const [chunkCount, usageCount] = await Promise.all([
    prisma.knowledgeChunk.count(),
    prisma.aiUsageLog.count(),
  ]);

  return NextResponse.json({
    configured: config.configured,
    chatModel: config.chatModel,
    embeddingModel: config.embeddingModel,
    chunkCount,
    totalAiRequests: usageCount,
  });
}

export async function POST() {
  try {
    const session = await getServerSession();
    if (!session?.user || session.user.role !== "admin") {
      return NextResponse.json({ error: "Forbidden. Admin access required." }, { status: 403 });
    }

    if (!getAiConfig().configured) {
      return NextResponse.json(
        { error: "AI_API_KEY is not configured. Add it before indexing embeddings." },
        { status: 503 }
      );
    }

    const startedAt = Date.now();
    const summary = await reindexAllEduFlexKnowledge();
    await emitTelemetrySpan("ai.reindex", Date.now() - startedAt, {
      courses: summary.courses,
      materials: summary.materials,
      assignments: summary.assignments,
      announcements: summary.announcements,
      totalChunks: summary.totalChunks,
    });
    return NextResponse.json({ success: true, ...summary });
  } catch (error) {
    console.error("[api/ai/reindex error]:", error);
    return NextResponse.json(
      { error: "Failed to re-index EduFlex knowledge base." },
      { status: 500 }
    );
  }
}
