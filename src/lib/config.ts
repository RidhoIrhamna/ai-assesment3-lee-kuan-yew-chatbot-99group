export interface GeminiModelConfig {
  fast: string;
  reasoning: string;
  critic: string;
  fallback: string;
  embedding: string;
}

export interface OpenRouterModelConfig {
  fast: string;
  reasoning: string;
  critic: string;
  fallback: string;
  siteUrl: string;
}

export function resolveGeminiModelConfig(): GeminiModelConfig {
  const fast = process.env.GEMINI_FAST_MODEL?.trim() || "gemini-3.8-flash";
  const reasoning =
    process.env.GEMINI_REASONING_MODEL?.trim() ||
    process.env.GEMINI_MODEL?.trim() ||
    "gemini-4-hydrogen";
  const critic =
    process.env.GEMINI_CRITIC_MODEL?.trim() ||
    process.env.GEMINI_JUDGE_MODEL?.trim() ||
    fast;
  const fallback = process.env.GEMINI_FALLBACK_MODEL?.trim() || fast;
  const embedding =
    process.env.GEMINI_EMBEDDING_MODEL?.trim() || "gemini-embedding-001";

  return { fast, reasoning, critic, fallback, embedding };
}

export function resolveOpenRouterModelConfig(): OpenRouterModelConfig {
  const fast =
    process.env.OPENROUTER_FAST_MODEL?.trim() ||
    "baidu/ernie-5.5-flash-preview:free";
  const reasoning =
    process.env.OPENROUTER_REASONING_MODEL?.trim() ||
    "baidu/ernie-5.5-flash-preview:free";
  const critic =
    process.env.OPENROUTER_CRITIC_MODEL?.trim() ||
    "nvidia/nemotron-3.5-super-vl:free";
  const fallback =
    process.env.OPENROUTER_FALLBACK_MODEL?.trim() || "openrouter/free";
  const siteUrl =
    process.env.OPENROUTER_SITE_URL?.trim() ||
    "https://ai-assesment3-lee-kuan-yew-chatbot-99group.netlify.app";

  return { fast, reasoning, critic, fallback, siteUrl };
}

export const CONFIG = {
  get llmProvider(): string {
    return (process.env.LLM_PROVIDER ?? "auto").trim().toLowerCase();
  },
  get geminiApiKey(): string {
    return (process.env.GEMINI_API_KEY ?? "").trim();
  },
  get openRouterApiKey(): string {
    return (process.env.OPENROUTER_API_KEY ?? "").trim();
  },
  get geminiEmbeddingModel(): string {
    return resolveGeminiModelConfig().embedding;
  },
  embeddingDim: 768,
  topK: 5,
  maxChunksPerDoc: 2,
};
