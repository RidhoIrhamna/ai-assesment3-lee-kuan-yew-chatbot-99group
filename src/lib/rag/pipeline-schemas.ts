import { z } from "zod";
import type { TokenUsage } from "../gemini";
import type { CitationItem } from "./citations";
import type { RetrievedChunk } from "./retriever";

export type StepId = "planner" | "grounder" | "synthesizer" | "critic" | "patcher";
export type TraceTier = "fast" | "hybrid_rag" | "reasoning" | "critic";

export const InquiryPlanSchema = z.object({
  category: z.enum([
    "governance",
    "geopolitics",
    "economy",
    "leadership_life",
    "modern_post_2015",
    "general_inquiry",
  ]),
  isPost2015: z.boolean(),
  containsFalsePremise: z.boolean(),
  isJailbreakAttempt: z.boolean(),
  archivalQueries: z.array(z.string().min(2)).min(1).max(3),
  reasoningBrief: z.string().min(5),
});

export type InquiryPlan = z.infer<typeof InquiryPlanSchema>;

export const CriticLlmOutputSchema = z.object({
  scores: z.object({
    archivalGrounding: z.number().min(0).max(35),
    personaAuthenticity: z.number().min(0).max(25),
    analyticalDirectness: z.number().min(0).max(20),
    temporalAndGuardrailHonesty: z.number().min(0).max(20),
  }),
  hasFabrication: z.boolean(),
  hasAiIsms: z.boolean(),
  critique: z.string().min(3),
  revisionDirective: z.string().nullable().optional(),
});

export type CriticLlmOutput = z.infer<typeof CriticLlmOutputSchema>;

export interface NormalizedCriticReport {
  scores: {
    archivalGrounding: number;
    personaAuthenticity: number;
    analyticalDirectness: number;
    temporalAndGuardrailHonesty: number;
  };
  totalScore: number;
  passed: boolean;
  hasFabrication: boolean;
  hasAiIsms: boolean;
  critique: string;
  revisionDirective: string | null;
  deterministicPenalties: string[];
}

export interface PatchRecord {
  scoreBefore: number;
  scoreAfter: number;
  passedAfter: boolean;
  decision: "accepted" | "reverted";
  rollbackReason: string | null;
  directive: string;
  beforeAnswer: string;
  afterAnswer: string;
}

export interface StepTrace {
  step: StepId;
  label: string;
  model: string;
  tier: TraceTier;
  fallbackUsed: boolean;
  durationMs: number;
  usage: TokenUsage;
  summary: string;
}

export interface LkyPipelineResult {
  answer: string;
  citations: CitationItem[];
  retrievedChunks: RetrievedChunk[];
  plan: InquiryPlan;
  initialCritic: NormalizedCriticReport;
  finalCritic: NormalizedCriticReport;
  criticSkipped: boolean;
  criticSkipReason: string | null;
  patch: PatchRecord | null;
  steps: StepTrace[];
  totalDurationMs: number;
  totalUsage: TokenUsage;
  telemetry: {
    provider: "gemini" | "openrouter";
    standaloneQuery: string;
    archivalQueries: string[];
    retrievalMode: "hybrid" | "bm25";
    lowConfidence: boolean;
    latencyMs: number;
    model: string;
    fallbackUsed: boolean;
    citationValidityRate: number;
    usedCitationIndices: number[];
    invalidCitationIndices: number[];
  };
}

export type PipelineEvent =
  | {
      type: "step:start";
      step: StepId;
      label: string;
      model: string;
      tier: TraceTier;
    }
  | {
      type: "step:complete";
      trace: StepTrace;
      plan?: InquiryPlan;
    }
  | {
      type: "grounding:sources";
      citations: CitationItem[];
      retrievalMode: "hybrid" | "bm25";
      lowConfidence: boolean;
    }
  | {
      type: "critic:review";
      phase: "initial" | "final";
      report: NormalizedCriticReport;
    }
  | {
      type: "patch:applied";
      patch: PatchRecord;
    }
  | {
      type: "critic:skipped";
      phase: "critic" | "patcher";
      reason: string;
    }
  | {
      type: "response:ready";
      result: LkyPipelineResult;
    }
  | {
      type: "pipeline:error";
      code: string;
      message: string;
    };
