import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStorageConfigStatus } from "@/src/lib/object-storage";
import { emitTelemetrySpan, getObservabilityStatus } from "@/src/lib/telemetry";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  let dbConnected = false;
  let dbLatencyMs: number | null = null;
  let dbTimeIso: string | null = null;

  try {
    const dbStart = Date.now();
    const rows = await prisma.$queryRaw<{ now: Date }[]>`SELECT NOW() as now`;
    dbLatencyMs = Date.now() - dbStart;
    dbConnected = true;
    dbTimeIso = rows?.[0]?.now ? new Date(rows[0].now).toISOString() : new Date().toISOString();
  } catch {
    dbConnected = false;
  }

  const storage = getStorageConfigStatus();
  const observability = getObservabilityStatus();
  const totalDurationMs = Date.now() - startedAt;

  await emitTelemetrySpan("http.get.api.health", totalDurationMs, {
    "db.connected": dbConnected,
    "db.latency_ms": dbLatencyMs ?? -1,
    "storage.r2_configured": storage.r2Configured,
  });

  const payload = {
    status: dbConnected ? "ok" : "degraded",
    app: "EduFlex LMS",
    domain: process.env.NEXT_PUBLIC_APP_URL || "https://eduflex.richv.win",
    timestamp: new Date().toISOString(),
    database: {
      provider: "Neon Serverless PostgreSQL",
      connected: dbConnected,
      latencyMs: dbLatencyMs,
      serverTime: dbTimeIso,
    },
    storage: {
      primaryProvider: storage.primaryProvider,
      primaryBucket: storage.primaryBucket,
      backupProvider: storage.r2BackupProvider,
      backupBucket: storage.r2Bucket,
      r2Configured: storage.r2Configured,
    },
    observability,
    responseTimeMs: totalDurationMs,
  };

  return NextResponse.json(payload, {
    status: dbConnected ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
