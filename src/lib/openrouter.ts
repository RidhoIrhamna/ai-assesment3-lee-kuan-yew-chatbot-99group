import {
  CONFIG,
  resolveOpenRouterModelConfig,
  type OpenRouterModelConfig,
} from "./config";
import {
  addTokenUsage,
  LlmPipelineError,
  parseJsonWithRepair,
  zeroUsage,
  type GenerateJsonParams,
  type GenerateJsonResult,
  type GenerateTextParams,
  type GenerateTextResult,
  type LlmClient,
  type LlmMessage,
  type ModelTier,
  type TokenUsage,
} from "./gemini";

interface OpenRouterChatResponse {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: {
    code?: number;
    message?: string;
  };
}

function extractOpenRouterUsage(
  usage?: OpenRouterChatResponse["usage"],
): TokenUsage {
  const promptTokens = usage?.prompt_tokens ?? 0;
  const candidatesTokens = usage?.completion_tokens ?? 0;
  const totalTokens = usage?.total_tokens ?? promptTokens + candidatesTokens;
  return { promptTokens, candidatesTokens, totalTokens };
}

function classifyOpenRouterStatus(
  status: number,
  message: string,
): LlmPipelineError {
  if (status === 429) {
    return new LlmPipelineError(
      "RATE_LIMIT",
      "OpenRouter free-tier rate limit reached (429). Retry shortly or switch LLM_PROVIDER to gemini.",
    );
  }
  if (status === 401 || status === 403) {
    return new LlmPipelineError(
      "AUTH_ERROR",
      "OpenRouter API key was rejected (401/403). Check OPENROUTER_API_KEY in .env.local.",
    );
  }
  if (status === 404) {
    return new LlmPipelineError(
      "MODEL_NOT_FOUND",
      `OpenRouter model not found (${message}). Using fallback or update OPENROUTER_*_MODEL.`,
    );
  }
  return new LlmPipelineError("UNKNOWN_ERROR", message);
}

function isRetryableWithFallback(err: LlmPipelineError): boolean {
  return (
    err.code === "RATE_LIMIT" ||
    err.code === "MODEL_NOT_FOUND" ||
    err.code === "PARSE_ERROR" ||
    err.code === "UNKNOWN_ERROR"
  );
}

export class OpenRouterLlmClient implements LlmClient {
  private readonly apiKey: string;
  private readonly models: OpenRouterModelConfig;
  private readonly endpoint = "https://openrouter.ai/api/v1/chat/completions";

  constructor(apiKey?: string, models?: OpenRouterModelConfig) {
    const resolvedKey = apiKey?.trim() || CONFIG.openRouterApiKey;
    if (!resolvedKey) {
      throw new LlmPipelineError(
        "MISSING_API_KEY",
        "OPENROUTER_API_KEY is not configured. Add OPENROUTER_API_KEY or GEMINI_API_KEY to .env.local.",
      );
    }
    this.apiKey = resolvedKey;
    this.models = models ?? resolveOpenRouterModelConfig();
  }

  getModelForTier(tier: ModelTier): string {
    return this.models[tier];
  }

  private async callChatCompletion(payload: {
    model: string;
    systemPrompt: string;
    userPrompt: string;
    history?: LlmMessage[];
    maxOutputTokens: number;
    temperature: number;
    jsonMode: boolean;
  }): Promise<{ text: string; model: string; usage: TokenUsage }> {
    const messages = [
      { role: "system" as const, content: payload.systemPrompt },
      ...(payload.history ?? []).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      { role: "user" as const, content: payload.userPrompt },
    ];

    const body: Record<string, unknown> = {
      model: payload.model,
      messages,
      max_tokens: payload.maxOutputTokens,
      temperature: payload.temperature,
      // Prevent reasoning models from exhausting max_tokens on hidden reasoning
      reasoning: { enabled: false },
    };

    if (payload.jsonMode) {
      body.response_format = { type: "json_object" };
    }

    const res = await fetch(this.endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": this.models.siteUrl,
        "X-Title": "99 Group LKY Archival Chatbot",
      },
      body: JSON.stringify(body),
    });

    const rawBody = await res.text();
    let parsed: OpenRouterChatResponse | null = null;
    try {
      parsed = JSON.parse(rawBody) as OpenRouterChatResponse;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const errMsg =
        parsed?.error?.message || rawBody || `OpenRouter HTTP ${res.status}`;
      throw classifyOpenRouterStatus(res.status, errMsg);
    }

    if (parsed?.error) {
      throw classifyOpenRouterStatus(
        parsed.error.code ?? 502,
        parsed.error.message || "OpenRouter upstream provider error",
      );
    }

    const text = parsed?.choices?.[0]?.message?.content?.trim() ?? "";
    if (!text) {
      throw new LlmPipelineError(
        "UNKNOWN_ERROR",
        "Empty response returned by OpenRouter.",
      );
    }

    return {
      text,
      model: parsed?.model || payload.model,
      usage: extractOpenRouterUsage(parsed?.usage),
    };
  }

  async generateText(params: GenerateTextParams): Promise<GenerateTextResult> {
    const primaryModel = this.models[params.tier];

    const invoke = (modelName: string) =>
      this.callChatCompletion({
        model: modelName,
        systemPrompt: params.systemPrompt,
        userPrompt: params.userPrompt,
        history: params.history,
        maxOutputTokens: params.maxOutputTokens ?? 1200,
        temperature: params.temperature ?? 0.4,
        jsonMode: false,
      });

    try {
      const res = await invoke(primaryModel);
      return { ...res, fallbackUsed: false };
    } catch (err) {
      const classified =
        err instanceof LlmPipelineError
          ? err
          : new LlmPipelineError(
              "UNKNOWN_ERROR",
              err instanceof Error ? err.message : String(err),
            );

      if (
        this.models.fallback !== primaryModel &&
        isRetryableWithFallback(classified)
      ) {
        const fallbackRes = await invoke(this.models.fallback);
        return { ...fallbackRes, fallbackUsed: true };
      }

      throw classified;
    }
  }

  async generateStructuredJson<T>(
    params: GenerateJsonParams<T>,
  ): Promise<GenerateJsonResult<T>> {
    const primaryModel = this.models[params.tier];

    const invoke = async (modelName: string) => {
      const first = await this.callChatCompletion({
        model: modelName,
        systemPrompt: params.systemPrompt,
        userPrompt: params.userPrompt,
        maxOutputTokens: params.maxOutputTokens ?? 1000,
        temperature: params.temperature ?? 0,
        jsonMode: true,
      });

      let repairUsage = zeroUsage();
      const data = await parseJsonWithRepair(
        first.text,
        params.zodSchema,
        async (malformed, issue) => {
          const repair = await this.callChatCompletion({
            model: this.models.fallback,
            systemPrompt:
              "You are a strict JSON repair utility. Return ONLY a single valid JSON object matching the required keys.",
            userPrompt: [
              `Fix the malformed JSON below so it satisfies this validation error: ${issue}`,
              `Malformed payload:\n${malformed}`,
            ].join("\n\n"),
            maxOutputTokens: params.maxOutputTokens ?? 1000,
            temperature: 0,
            jsonMode: true,
          });
          repairUsage = repair.usage;
          return repair.text;
        },
      );

      return {
        data,
        model: first.model,
        usage: addTokenUsage(first.usage, repairUsage),
      };
    };

    try {
      const res = await invoke(primaryModel);
      return { ...res, fallbackUsed: false };
    } catch (err) {
      const classified =
        err instanceof LlmPipelineError
          ? err
          : new LlmPipelineError(
              "UNKNOWN_ERROR",
              err instanceof Error ? err.message : String(err),
            );

      if (
        this.models.fallback !== primaryModel &&
        isRetryableWithFallback(classified)
      ) {
        const fallbackRes = await invoke(this.models.fallback);
        return { ...fallbackRes, fallbackUsed: true };
      }

      throw classified;
    }
  }
}
