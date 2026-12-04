import type { Instrumentation } from "next";
import { emitTelemetryLog, getObservabilityStatus } from "@/src/lib/telemetry";

export async function register() {
  const status = getObservabilityStatus();
  await emitTelemetryLog("info", "server.startup", {
    runtime: process.env.NEXT_RUNTIME || "nodejs",
    lokiConfigured: status.lokiConfigured,
    tempoConfigured: status.tempoConfigured,
  });
}

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context
) => {
  const errorObj = err instanceof Error ? err : new Error(String(err));
  await emitTelemetryLog("error", "server.request_error", {
    path: request.path,
    method: request.method,
    routerKind: context.routerKind,
    routePath: context.routePath,
    routeType: context.routeType,
    message: errorObj.message,
    digest: (err as { digest?: string })?.digest,
  });
};
