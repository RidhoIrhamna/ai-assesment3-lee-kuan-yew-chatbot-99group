import {
  CONFIG,
  resolveGeminiModelConfig,
  resolveOpenRouterModelConfig,
} from "./config";
import {
  GeminiLlmClient,
  LlmPipelineError,
  type GenerateJsonParams,
  type GenerateJsonResult,
  type GenerateTextParams,
  type GenerateTextResult,
  type LlmClient,
  type ModelTier,
} from "./gemini";
import { OpenRouterLlmClient } from "./openrouter";

export type LlmProvider = "auto" | "gemini" | "openrouter";

function shouldFailoverToSecondary(err: unknown): boolean {
  if (!(err instanceof LlmPipelineError)) return false;
  return (
    err.code === "RATE_LIMIT" ||
    err.code === "MODEL_NOT_FOUND" ||
    err.code === "UNKNOWN_ERROR"
  );
}

/**
 * Wraps a primary LlmClient (OpenRouter) with a secondary LlmClient (Gemini)
 * so 429 rate-limits or upstream outages automatically fail over seamlessly.
 */
export class FailoverLlmClient implements LlmClient {
  constructor(
    private readonly primary: LlmClient,
    private readonly secondary: LlmClient,
  ) {}

  getModelForTier(tier: ModelTier): string {
    return this.primary.getModelForTier(tier);
  }

  async generateText(params: GenerateTextParams): Promise<GenerateTextResult> {
    try {
      return await this.primary.generateText(params);
    } catch (err) {
      if (!shouldFailoverToSecondary(err)) throw err;
      const res = await this.secondary.generateText(params);
      return { ...res, fallbackUsed: true };
    }
  }

  async generateStructuredJson<T>(
    params: GenerateJsonParams<T>,
  ): Promise<GenerateJsonResult<T>> {
    try {
      return await this.primary.generateStructuredJson(params);
    } catch (err) {
      if (!shouldFailoverToSecondary(err)) throw err;
      const res = await this.secondary.generateStructuredJson(params);
      return { ...res, fallbackUsed: true };
    }
  }
}

export function isAnyLlmConfigured(): boolean {
  return Boolean(CONFIG.openRouterApiKey || CONFIG.geminiApiKey);
}

export function resolveActiveProvider(
  preferredProvider?: LlmProvider,
): "gemini" | "openrouter" | null {
  const envProvider = CONFIG.llmProvider;
  const requested: LlmProvider =
    preferredProvider && preferredProvider !== "auto"
      ? preferredProvider
      : envProvider === "openrouter" || envProvider === "gemini"
        ? envProvider
        : "auto";

  if (requested === "openrouter") {
    return CONFIG.openRouterApiKey ? "openrouter" : null;
  }
  if (requested === "gemini") {
    return CONFIG.geminiApiKey ? "gemini" : null;
  }
  if (CONFIG.openRouterApiKey) return "openrouter";
  if (CONFIG.geminiApiKey) return "gemini";
  return null;
}

export function createLlmClient(preferredProvider?: LlmProvider): {
  provider: "gemini" | "openrouter";
  client: LlmClient;
} {
  const envProvider = CONFIG.llmProvider;
  const requested: LlmProvider =
    preferredProvider && preferredProvider !== "auto"
      ? preferredProvider
      : envProvider === "openrouter" || envProvider === "gemini"
        ? envProvider
        : "auto";

  if (requested === "openrouter") {
    return { provider: "openrouter", client: new OpenRouterLlmClient() };
  }

  if (requested === "gemini") {
    return { provider: "gemini", client: new GeminiLlmClient() };
  }

  // Auto-detect: prefer OpenRouter, with automatic failover to Gemini if both keys exist
  if (CONFIG.openRouterApiKey && CONFIG.geminiApiKey) {
    return {
      provider: "openrouter",
      client: new FailoverLlmClient(
        new OpenRouterLlmClient(),
        new GeminiLlmClient(),
      ),
    };
  }

  if (CONFIG.openRouterApiKey) {
    return { provider: "openrouter", client: new OpenRouterLlmClient() };
  }

  if (CONFIG.geminiApiKey) {
    return { provider: "gemini", client: new GeminiLlmClient() };
  }

  throw new LlmPipelineError(
    "MISSING_API_KEY",
    "Neither OPENROUTER_API_KEY nor GEMINI_API_KEY is configured. Add one in .env.local or Netlify environment variables.",
  );
}

export function getProviderStatus(preferredProvider?: LlmProvider) {
  const hasOpenRouterKey = Boolean(CONFIG.openRouterApiKey);
  const hasGeminiKey = Boolean(CONFIG.geminiApiKey);
  const activeProvider = resolveActiveProvider(preferredProvider);
  const geminiModels = resolveGeminiModelConfig();
  const openRouterModels = resolveOpenRouterModelConfig();

  const activeModels =
    activeProvider === "openrouter"
      ? {
          fast: openRouterModels.fast,
          reasoning: openRouterModels.reasoning,
          critic: openRouterModels.critic,
          fallback: openRouterModels.fallback,
          embedding: geminiModels.embedding,
        }
      : {
          fast: geminiModels.fast,
          reasoning: geminiModels.reasoning,
          critic: geminiModels.critic,
          fallback: geminiModels.fallback,
          embedding: geminiModels.embedding,
        };

  return {
    activeProvider,
    apiKeyConfigured: Boolean(activeProvider),
    hasOpenRouterKey,
    hasGeminiKey,
    models: activeModels,
  };
}
