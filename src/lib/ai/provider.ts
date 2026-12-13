import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

const DEFAULT_BASE_URL = "https://opencode.ai/inference/openai/v1";
const DEFAULT_CHAT_MODEL = "deepseek-v4.1-flash";
const DEFAULT_EMBEDDING_MODEL = "text-embedding-3-small";

export function getAiConfig() {
  const baseURL = (process.env.AI_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const apiKey = process.env.AI_API_KEY || process.env.OPENCODE_ZEN_API_KEY || "";
  const chatModel = process.env.AI_CHAT_MODEL || DEFAULT_CHAT_MODEL;
  const embeddingModel = process.env.AI_EMBEDDING_MODEL || DEFAULT_EMBEDDING_MODEL;

  return {
    baseURL,
    apiKey,
    chatModel,
    embeddingModel,
    configured: Boolean(apiKey),
  };
}

export function isAiConfigured(): boolean {
  return getAiConfig().configured;
}

function getProvider() {
  const { baseURL, apiKey } = getAiConfig();
  if (!apiKey) {
    throw new Error("AI_API_KEY is not configured. Add it to .env.local or Vercel environment variables.");
  }

  return createOpenAICompatible({
    name: "opencode-zen",
    baseURL,
    apiKey,
    includeUsage: true,
    supportsStructuredOutputs: true,
  });
}

export function extractJsonObject(raw: string): unknown {
  let candidate = raw.trim();
  if (candidate.startsWith("```")) {
    candidate = candidate.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error("AI did not return a valid JSON object.");
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

export function getAiChatModel(overrideModel?: string) {
  const { chatModel } = getAiConfig();
  return getProvider().chatModel(overrideModel || chatModel);
}

export function getAiEmbeddingModel(overrideModel?: string) {
  const { embeddingModel } = getAiConfig();
  return getProvider().embeddingModel(overrideModel || embeddingModel);
}
