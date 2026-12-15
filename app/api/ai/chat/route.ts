import { convertToModelMessages, stepCountIs, streamText, type UIMessage } from "ai";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/src/actions/auth";
import { getAiChatModel, getAiConfig } from "@/src/lib/ai/provider";
import { buildSystemPrompt, buildToolsForUser } from "@/src/lib/ai/tools";
import { emitTelemetrySpan } from "@/src/lib/telemetry";

export const maxDuration = 60;

const HOURLY_RATE_LIMIT = 60;

export async function POST(request: Request) {
  try {
    const session = await getServerSession();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized. Please sign in to use EduFlex AI." }, { status: 401 });
    }

    const config = getAiConfig();
    if (!config.configured) {
      return NextResponse.json(
        { error: "EduFlex AI is not configured yet. Set AI_API_KEY in .env.local or Vercel." },
        { status: 503 }
      );
    }

    const body = (await request.json().catch(() => null)) as {
      messages?: UIMessage[];
      portal?: string;
    } | null;

    const messages = body?.messages;
    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: "Messages array is required." }, { status: 400 });
    }

    // Simple per-user hourly rate limit backed by Neon AiUsageLog
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentCount = await prisma.aiUsageLog.count({
      where: { userId: session.user.id, createdAt: { gte: oneHourAgo } },
    });
    if (recentCount >= HOURLY_RATE_LIMIT) {
      return NextResponse.json(
        { error: "Hourly AI request limit reached. Please try again shortly." },
        { status: 429 }
      );
    }

    const startedAt = Date.now();
    const portal = body?.portal || session.user.role;
    const tools = await buildToolsForUser(session.user);
    const modelMessages = await convertToModelMessages(messages.slice(-20));

    const result = streamText({
      model: getAiChatModel(),
      system: buildSystemPrompt(session.user, portal),
      messages: modelMessages,
      tools,
      stopWhen: stepCountIs(5),
      onFinish: async ({ usage }) => {
        const promptTokens = usage.inputTokens ?? 0;
        const completionTokens = usage.outputTokens ?? 0;
        try {
          await prisma.aiUsageLog.create({
            data: {
              userId: session.user.id,
              role: session.user.role,
              portal,
              model: config.chatModel,
              promptTokens,
              completionTokens,
            },
          });
        } catch (logError) {
          console.error("[ai/chat usage log error]:", logError);
        }
        await emitTelemetrySpan("ai.chat", Date.now() - startedAt, {
          portal,
          role: session.user.role,
          model: config.chatModel,
          promptTokens,
          completionTokens,
        });
      },
    });

    return result.toUIMessageStreamResponse();
  } catch (error) {
    console.error("[api/ai/chat error]:", error);
    return NextResponse.json(
      { error: "Unable to process AI request right now." },
      { status: 500 }
    );
  }
}
