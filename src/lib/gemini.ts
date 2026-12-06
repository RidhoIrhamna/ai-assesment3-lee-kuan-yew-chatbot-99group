import { GoogleGenAI, type Content } from "@google/genai";
import type { z } from "zod";
import {
  CONFIG,
  resolveGeminiModelConfig,
  type GeminiModelConfig,
} from "./config";

export type ModelTier = "fast" | "reasoning" | "critic";

export type LlmErrorCode =
  | "MISSING_API_KEY"
  | "RATE_LIMIT"
  | "AUTH_ERROR"
  | "MODEL_NOT_FOUND"
  | "PARSE_ERROR"
  | "UNKNOWN_ERROR";

export class LlmPipelineError extends Error {
  public readonly code: LlmErrorCode;

  constructor(code: LlmErrorCode, message: string) {
    super(message);
    this.name = "LlmPipelineError";
    this.code = code;
  }
}

export interface LlmMessage {
  role: "user" | "assistant";
  content: string;
}

export interface GenerateTextParams {
  tier: ModelTier;
  systemPrompt: string;
  userPrompt: string;
  history?: LlmMessage[];
  maxOutputTokens?: number;
  temperature?: number;
}

export interface TokenUsage {
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
}

export function zeroUsage(): TokenUsage {
  return { promptTokens: 0, candidatesTokens: 0, totalTokens: 0 };
}

export function addTokenUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    promptTokens: a.promptTokens + b.promptTokens,
    candidatesTokens: a.candidatesTokens + b.candidatesTokens,
    totalTokens: a.totalTokens + b.totalTokens,
  };
}

export function extractGeminiUsage(usageMetadata?: {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}): TokenUsage {
  const promptTokens = usageMetadata?.promptTokenCount ?? 0;
  const candidatesTokens = usageMetadata?.candidatesTokenCount ?? 0;
  const totalTokens =
    usageMetadata?.totalTokenCount ?? promptTokens + candidatesTokens;
  return { promptTokens, candidatesTokens, totalTokens };
}

export interface GenerateTextResult {
  text: string;
  model: string;
  fallbackUsed: boolean;
  usage: TokenUsage;
}

export interface GenerateJsonParams<T> {
  tier: ModelTier;
  systemPrompt: string;
  userPrompt: string;
  zodSchema: z.ZodType<T>;
  maxOutputTokens?: number;
  temperature?: number;
}

export interface GenerateJsonResult<T> {
  data: T;
  model: string;
  fallbackUsed: boolean;
  usage: TokenUsage;
}

export interface LlmClient {
  getModelForTier(tier: ModelTier): string;
  generateText(params: GenerateTextParams): Promise<GenerateTextResult>;
  generateStructuredJson<T>(
    params: GenerateJsonParams<T>,
  ): Promise<GenerateJsonResult<T>>;
}

export function isGeminiConfigured(): boolean {
  return CONFIG.geminiApiKey.length > 0;
}

export function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch && fencedMatch[1]) {
    return fencedMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export async function parseJsonWithRepair<T>(
  rawText: string,
  zodSchema: z.ZodType<T>,
  repairFn?: (malformedText: string, validationIssue: string) => Promise<string>,
): Promise<T> {
  const tryParse = (
    candidate: string,
  ): { ok: true; data: T } | { ok: false; issue: string } => {
    try {
      const cleaned = stripJsonFences(candidate);
      const parsed = JSON.parse(cleaned);
      const result = zodSchema.safeParse(parsed);
      if (result.success) {
        return { ok: true, data: result.data };
      }
      return {
        ok: false,
        issue: result.error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; "),
      };
    } catch (e) {
      return {
        ok: false,
        issue: e instanceof Error ? e.message : "Invalid JSON syntax",
      };
    }
  };

  const firstAttempt = tryParse(rawText);
  if (firstAttempt.ok) return firstAttempt.data;

  if (repairFn) {
    const repairedRaw = await repairFn(rawText, firstAttempt.issue);
    const secondAttempt = tryParse(repairedRaw);
    if (secondAttempt.ok) return secondAttempt.data;
    throw new LlmPipelineError(
      "PARSE_ERROR",
      `Model output remained invalid after JSON repair (${secondAttempt.issue}).`,
    );
  }

  throw new LlmPipelineError(
    "PARSE_ERROR",
    `Model returned invalid structured JSON (${firstAttempt.issue}).`,
  );
}

export function classifyGeminiError(err: unknown): LlmPipelineError {
  if (err instanceof LlmPipelineError) return err;

  const msg =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : "Unknown Gemini API error";
  const lower = msg.toLowerCase();

  if (
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  ) {
    return new LlmPipelineError(
      "RATE_LIMIT",
      "Gemini API rate limit or quota reached (429). Retry shortly or configure OPENROUTER_API_KEY.",
    );
  }

  if (
    lower.includes("401") ||
    lower.includes("403") ||
    lower.includes("api_key_invalid") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthorized")
  ) {
    return new LlmPipelineError(
      "AUTH_ERROR",
      "Gemini API key was rejected or lacks permission for this model. Check GEMINI_API_KEY in .env.local.",
    );
  }

  if (lower.includes("404") || lower.includes("not found")) {
    return new LlmPipelineError(
      "MODEL_NOT_FOUND",
      `Configured Gemini model was not found (${msg}). Update GEMINI_*_MODEL in .env.local.`,
    );
  }

  return new LlmPipelineError("UNKNOWN_ERROR", `Gemini API request failed: ${msg}`);
}

function shouldAttemptModelFallback(err: LlmPipelineError): boolean {
  return (
    err.code === "RATE_LIMIT" ||
    err.code === "MODEL_NOT_FOUND" ||
    err.code === "AUTH_ERROR"
  );
}

export class GeminiLlmClient implements LlmClient {
  private readonly ai: GoogleGenAI;
  private readonly models: GeminiModelConfig;

  constructor(apiKey?: string, models?: GeminiModelConfig) {
    const resolvedKey = apiKey?.trim() || CONFIG.geminiApiKey;
    if (!resolvedKey) {
      throw new LlmPipelineError(
        "MISSING_API_KEY",
        "GEMINI_API_KEY is not configured. Add GEMINI_API_KEY or OPENROUTER_API_KEY to .env.local.",
      );
    }
    this.ai = new GoogleGenAI({ apiKey: resolvedKey });
    this.models = models ?? resolveGeminiModelConfig();
  }

  getModelForTier(tier: ModelTier): string {
    return this.models[tier];
  }

  async generateText(params: GenerateTextParams): Promise<GenerateTextResult> {
    const primaryModel = this.models[params.tier];
    const canFallback = this.models.fallback !== primaryModel;

    const contents: Content[] = [
      ...(params.history ?? []).map((turn) => ({
        role: turn.role === "assistant" ? ("model" as const) : ("user" as const),
        parts: [{ text: turn.content }],
      })),
      { role: "user", parts: [{ text: params.userPrompt }] },
    ];

    const invoke = async (modelName: string) => {
      try {
        const response = await this.ai.models.generateContent({
          model: modelName,
          contents,
          config: {
            systemInstruction: params.systemPrompt,
            temperature: params.temperature ?? 0.4,
            maxOutputTokens: params.maxOutputTokens ?? 1200,
          },
        });
        const text = response.text?.trim();
        if (!text) {
          throw new LlmPipelineError(
            "UNKNOWN_ERROR",
            "Empty response returned by Gemini API.",
          );
        }
        return {
          text,
          model: modelName,
          usage: extractGeminiUsage(response.usageMetadata),
        };
      } catch (err) {
        throw classifyGeminiError(err);
      }
    };

    try {
      const res = await invoke(primaryModel);
      return { ...res, fallbackUsed: false };
    } catch (err) {
      const classified = classifyGeminiError(err);
      if (canFallback && shouldAttemptModelFallback(classified)) {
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
    const canFallback = this.models.fallback !== primaryModel;

    const invoke = async (modelName: string) => {
      try {
        const response = await this.ai.models.generateContent({
          model: modelName,
          contents: params.userPrompt,
          config: {
            systemInstruction: params.systemPrompt,
            responseMimeType: "application/json",
            temperature: params.temperature ?? 0,
            maxOutputTokens: params.maxOutputTokens ?? 1000,
          },
        });
        const raw = response.text?.trim() ?? "";
        const baseUsage = extractGeminiUsage(response.usageMetadata);
        let repairUsage = zeroUsage();

        const data = await parseJsonWithRepair(
          raw,
          params.zodSchema,
          async (malformed, issue) => {
            const repairResp = await this.ai.models.generateContent({
              model: this.models.fallback,
              contents: [
                "Fix the following malformed JSON so it strictly conforms to the required schema.",
                `Validation error: ${issue}`,
                `Malformed payload:\n${malformed}`,
              ].join("\n\n"),
              config: {
                systemInstruction:
                  "You are a strict JSON syntax repair utility. Return ONLY valid JSON.",
                responseMimeType: "application/json",
                temperature: 0,
                maxOutputTokens: params.maxOutputTokens ?? 1000,
              },
            });
            repairUsage = extractGeminiUsage(repairResp.usageMetadata);
            return repairResp.text?.trim() ?? "";
          },
        );

        return {
          data,
          model: modelName,
          usage: addTokenUsage(baseUsage, repairUsage),
        };
      } catch (err) {
        throw classifyGeminiError(err);
      }
    };

    try {
      const res = await invoke(primaryModel);
      return { ...res, fallbackUsed: false };
    } catch (err) {
      const classified = classifyGeminiError(err);
      if (canFallback && shouldAttemptModelFallback(classified)) {
        const fallbackRes = await invoke(this.models.fallback);
        return { ...fallbackRes, fallbackUsed: true };
      }
      throw classified;
    }
  }
}

export function l2Normalize(vec: number[]): number[] {
  let sumSq = 0;
  for (const v of vec) sumSq += v * v;
  const norm = Math.sqrt(sumSq);
  if (norm === 0) return vec;
  return vec.map((v) => Number((v / norm).toFixed(5)));
}

export async function embedText(
  text: string,
  taskType: "RETRIEVAL_QUERY" | "RETRIEVAL_DOCUMENT" = "RETRIEVAL_QUERY",
): Promise<number[]> {
  const [embedding] = await embedBatch([text], taskType);
  return embedding;
}

export async function embedBatch(
  texts: string[],
  taskType: "RETRIEVAL_QUERY" | "RETRIEVAL_DOCUMENT" = "RETRIEVAL_DOCUMENT",
): Promise<number[][]> {
  if (texts.length === 0) return [];
  const apiKey = CONFIG.geminiApiKey;
  if (!apiKey) {
    throw new LlmPipelineError(
      "MISSING_API_KEY",
      "GEMINI_API_KEY is required for generating dense embeddings.",
    );
  }
  const ai = new GoogleGenAI({ apiKey });
  try {
    const response = await ai.models.embedContent({
      model: CONFIG.geminiEmbeddingModel,
      contents: texts,
      config: {
        taskType,
        outputDimensionality: CONFIG.embeddingDim,
      },
    });
    const embeddings = response.embeddings ?? [];
    if (embeddings.length !== texts.length) {
      throw new Error(
        `Embedding count mismatch: expected ${texts.length}, received ${embeddings.length}.`,
      );
    }
    return embeddings.map((item) => l2Normalize(item.values ?? []));
  } catch (err) {
    throw classifyGeminiError(err);
  }
}
