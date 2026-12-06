import { createLlmClient, type LlmProvider } from "../llm-factory";
import { BASELINE_SYSTEM_PROMPT } from "../prompts/lkyPersona";
import { runLkyPipeline } from "./pipeline";
import type { LkyPipelineResult } from "./pipeline-schemas";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface AskLKYInput {
  question: string;
  history?: ChatTurn[];
  provider?: LlmProvider;
  enableCritic?: boolean;
}

export type AskLKYResponse = LkyPipelineResult;

export async function askLKY(input: AskLKYInput): Promise<AskLKYResponse> {
  const { provider, client } = createLlmClient(input.provider);
  return runLkyPipeline(
    { question: input.question, history: input.history },
    client,
    provider,
    () => {},
    { enableCritic: input.enableCritic ?? true },
  );
}

export async function askLKYBaseline(
  question: string,
  preferredProvider?: LlmProvider,
): Promise<{
  answer: string;
  latencyMs: number;
  model: string;
  provider: "gemini" | "openrouter";
}> {
  const startedAt = Date.now();
  const { provider, client } = createLlmClient(preferredProvider);
  const res = await client.generateText({
    tier: "reasoning",
    systemPrompt: BASELINE_SYSTEM_PROMPT,
    userPrompt: question,
    temperature: 0.4,
    maxOutputTokens: 1000,
  });
  return {
    answer: res.text,
    latencyMs: Date.now() - startedAt,
    model: res.model,
    provider,
  };
}
