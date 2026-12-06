import type { TokenUsage } from "./gemini";
import type {
  InquiryPlan,
  NormalizedCriticReport,
  PatchRecord,
  StepId,
  StepTrace,
  TraceTier,
} from "./rag/pipeline-schemas";

export type ActiveTab = "dialogue" | "corpus" | "eval";
export type ProviderChoice = "auto" | "openrouter" | "gemini";

export interface CitationItem {
  index: number;
  chunkId: string;
  docId: string;
  title: string;
  year: number;
  sourceType: string;
  sourceOrigin: string;
  url?: string;
  topics: string[];
  excerpt: string;
  rrfScore: number;
  denseScore: number | null;
  bm25Score: number;
}

export interface ChatTelemetry {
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
}

export interface PipelineLedgerData {
  plan: InquiryPlan | null;
  steps: StepTrace[];
  initialCritic: NormalizedCriticReport | null;
  finalCritic: NormalizedCriticReport | null;
  criticSkipped: boolean;
  criticSkipReason: string | null;
  patch: PatchRecord | null;
  totalDurationMs: number;
  totalUsage: TokenUsage;
}

export interface ActiveStepState {
  step: StepId;
  label: string;
  model: string;
  tier: TraceTier;
}

export interface DialogueTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: CitationItem[];
  telemetry?: ChatTelemetry;
  ledger?: PipelineLedgerData;
  createdAt: string;
}

export interface HealthInfo {
  status: string;
  provider: "gemini" | "openrouter" | null;
  apiKeyConfigured: boolean;
  hasOpenRouterKey: boolean;
  hasGeminiKey: boolean;
  retrievalMode: "hybrid" | "bm25";
  docCount: number;
  chunkCount: number;
  hasEmbeddings: boolean;
  hasEvalReport: boolean;
  models: {
    fast: string;
    reasoning: string;
    critic: string;
    fallback: string;
    embedding: string;
  };
}
