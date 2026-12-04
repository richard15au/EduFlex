export type TelemetryLevel = "info" | "warn" | "error";

export interface ObservabilityStatus {
  serviceName: string;
  environment: string;
  lokiConfigured: boolean;
  tempoConfigured: boolean;
  vercelLogsEnabled: boolean;
}

const SERVICE_NAME = process.env.OTEL_SERVICE_NAME?.trim() || "eduflex-lms";
const ENVIRONMENT = process.env.VERCEL_ENV?.trim() || process.env.NODE_ENV || "development";

export function getObservabilityStatus(): ObservabilityStatus {
  const lokiUrl = process.env.GRAFANA_LOKI_URL?.trim();
  const tempoEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();

  return {
    serviceName: SERVICE_NAME,
    environment: ENVIRONMENT,
    lokiConfigured: Boolean(lokiUrl),
    tempoConfigured: Boolean(tempoEndpoint),
    vercelLogsEnabled: true,
  };
}

function buildLokiAuthHeader(): string | undefined {
  const user = process.env.GRAFANA_LOKI_USER?.trim();
  const apiKey = process.env.GRAFANA_LOKI_API_KEY?.trim();
  if (!user || !apiKey) return undefined;
  return `Basic ${Buffer.from(`${user}:${apiKey}`).toString("base64")}`;
}

export async function emitTelemetryLog(
  level: TelemetryLevel,
  event: string,
  details: Record<string, unknown> = {}
): Promise<void> {
  const payload = {
    ts: new Date().toISOString(),
    level,
    service: SERVICE_NAME,
    env: ENVIRONMENT,
    event,
    ...details,
  };

  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }

  const lokiUrl = process.env.GRAFANA_LOKI_URL?.trim();
  if (!lokiUrl) return;

  try {
    const auth = buildLokiAuthHeader();
    const nsTimestamp = `${Date.now()}000000`;
    await fetch(lokiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(auth ? { Authorization: auth } : {}),
      },
      body: JSON.stringify({
        streams: [
          {
            stream: {
              service: SERVICE_NAME,
              env: ENVIRONMENT,
              level,
              event,
            },
            values: [[nsTimestamp, line]],
          },
        ],
      }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Never fail application requests if external telemetry endpoint is unreachable
  }
}

export async function emitTelemetrySpan(
  name: string,
  durationMs: number,
  attributes: Record<string, string | number | boolean> = {}
): Promise<void> {
  await emitTelemetryLog("info", "trace.span", {
    spanName: name,
    durationMs,
    attributes,
  });

  const otlpEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  if (!otlpEndpoint) return;

  try {
    const nowNs = BigInt(Date.now()) * BigInt(1_000_000);
    const startNs = nowNs - BigInt(Math.max(1, Math.round(durationMs))) * BigInt(1_000_000);
    const traceId = crypto.randomUUID().replace(/-/g, "");
    const spanId = traceId.slice(0, 16);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const extraHeaders = process.env.OTEL_EXPORTER_OTLP_HEADERS?.trim();
    if (extraHeaders) {
      for (const pair of extraHeaders.split(",")) {
        const idx = pair.indexOf("=");
        if (idx > 0) {
          headers[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
        }
      }
    }

    const tracesUrl = otlpEndpoint.endsWith("/v1/traces")
      ? otlpEndpoint
      : `${otlpEndpoint.replace(/\/$/, "")}/v1/traces`;

    await fetch(tracesUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        resourceSpans: [
          {
            resource: {
              attributes: [
                { key: "service.name", value: { stringValue: SERVICE_NAME } },
                { key: "deployment.environment", value: { stringValue: ENVIRONMENT } },
              ],
            },
            scopeSpans: [
              {
                scope: { name: "eduflex.instrumentation" },
                spans: [
                  {
                    traceId,
                    spanId,
                    name,
                    kind: 2,
                    startTimeUnixNano: startNs.toString(),
                    endTimeUnixNano: nowNs.toString(),
                    attributes: Object.entries(attributes).map(([key, val]) => ({
                      key,
                      value:
                        typeof val === "boolean"
                          ? { boolValue: val }
                          : typeof val === "number"
                            ? { doubleValue: val }
                            : { stringValue: String(val) },
                    })),
                  },
                ],
              },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Never fail application requests if external Tempo endpoint is unreachable
  }
}
