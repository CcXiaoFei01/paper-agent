const DEFAULT_LLM_PROVIDER = "zhipu";
const DEFAULT_LLM_PROTOCOL = "openai-compatible";
const DEFAULT_LLM_BASE_URL = "https://open.bigmodel.cn/api/paas/v4";
const DEFAULT_LLM_MODEL = "glm-4.7-flash";
const DEFAULT_TIMEOUT_MS = 120000;
const DEFAULT_TEMPERATURE = 0.2;
const DEFAULT_MAX_OUTPUT_TOKENS = 2400;

export type LlmProtocol = "openai-compatible";

export type LlmConfig = {
  provider: string;
  protocol: LlmProtocol;
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  temperature: number;
  maxOutputTokens: number;
};

function parsePositiveInteger(value: string | undefined, fallback: number) {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseTemperature(value: string | undefined, fallback: number) {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function getLlmConfig(): LlmConfig {
  const apiKey = process.env.LLM_API_KEY;

  if (!apiKey) {
    throw new Error("LLM_API_KEY is required before generating paper briefs");
  }

  const protocol = (process.env.LLM_PROTOCOL ?? DEFAULT_LLM_PROTOCOL) as LlmProtocol;

  if (protocol !== "openai-compatible") {
    throw new Error(`Unsupported LLM_PROTOCOL: ${protocol}`);
  }

  return {
    provider: process.env.LLM_PROVIDER ?? DEFAULT_LLM_PROVIDER,
    protocol,
    apiKey,
    baseUrl: process.env.LLM_BASE_URL ?? DEFAULT_LLM_BASE_URL,
    model: process.env.LLM_MODEL ?? DEFAULT_LLM_MODEL,
    timeoutMs: parsePositiveInteger(process.env.LLM_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
    temperature: parseTemperature(process.env.LLM_TEMPERATURE, DEFAULT_TEMPERATURE),
    maxOutputTokens: parsePositiveInteger(
      process.env.LLM_MAX_OUTPUT_TOKENS,
      DEFAULT_MAX_OUTPUT_TOKENS
    )
  };
}

export function isLlmConfigured() {
  return Boolean(process.env.LLM_API_KEY);
}
