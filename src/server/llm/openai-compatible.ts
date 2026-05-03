import type { LlmConfig } from "./config";

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type OpenAiCompatibleResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
  };
};

export async function createJsonChatCompletion(input: {
  config: LlmConfig;
  messages: ChatMessage[];
}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.config.timeoutMs);

  let response: Response;

  try {
    response = await fetch(`${input.config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.config.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: input.config.model,
        messages: input.messages,
        temperature: input.config.temperature,
        max_tokens: input.config.maxOutputTokens,
        response_format: {
          type: "json_object"
        }
      }),
      cache: "no-store",
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }

  const rawText = await response.text();

  if (!response.ok) {
    throw new Error(`LLM request failed: ${response.status} ${rawText}`);
  }

  let parsed: OpenAiCompatibleResponse;

  try {
    parsed = JSON.parse(rawText) as OpenAiCompatibleResponse;
  } catch {
    throw new Error("LLM response is not valid JSON");
  }

  if (parsed.error?.message) {
    throw new Error(parsed.error.message);
  }

  const content = parsed.choices?.[0]?.message?.content;

  if (!content) {
    throw new Error("LLM response did not include message content");
  }

  return {
    content,
    rawResponse: parsed
  };
}
