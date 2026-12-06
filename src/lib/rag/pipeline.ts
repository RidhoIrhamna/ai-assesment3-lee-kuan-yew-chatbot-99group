import {
  addTokenUsage,
  classifyGeminiError,
  zeroUsage,
  type LlmClient,
  type TokenUsage,
} from "../gemini";
import {
  buildCriticUserPrompt,
  buildPatcherUserPrompt,
  buildPlannerUserPrompt,
  buildSynthesizerUserPrompt,
  CRITIC_SYSTEM_PROMPT,
  LKY_SYSTEM_PROMPT,
  PATCHER_SYSTEM_PROMPT,
  PLANNER_SYSTEM_PROMPT,
} from "../prompts/lkyPersona";
import {
  countAiIsms,
  extractAndValidateCitations,
  type CitationAnalysis,
} from "./citations";
import type { ChatTurn } from "./engine";
import {
  CriticLlmOutputSchema,
  InquiryPlanSchema,
  type CriticLlmOutput,
  type InquiryPlan,
  type LkyPipelineResult,
  type NormalizedCriticReport,
  type PatchRecord,
  type PipelineEvent,
  type StepId,
  type StepTrace,
} from "./pipeline-schemas";
import { retrieveMultiQuery, type RetrievedChunk } from "./retriever";

export const PASSING_SCORE_THRESHOLD = 80;

const DEFAULT_STEP_TIMEOUTS_MS: Record<StepId, number> = {
  planner: 25000,
  grounder: 15000,
  synthesizer: 45000,
  critic: 30000,
  patcher: 35000,
};

export interface LkyPipelineOptions {
  enableCritic?: boolean;
  disableHeuristicPlanner?: boolean;
  stepTimeoutsMs?: Partial<Record<StepId, number>>;
}

async function withStepTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  stepLabel: string,
): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${stepLabel} timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function formatArchivalContext(items: RetrievedChunk[]): string {
  return items
    .map((item, idx) => {
      const n = idx + 1;
      const c = item.chunk;
      return `[${n}] ${c.title} (${c.year} | ${c.source_type} | ${c.source_origin})\n${c.text}`;
    })
    .join("\n\n---\n\n");
}

/**
 * Deterministically clamps 4 critic axes, applies hard penalties for invalid
 * citations or AI-isms, and recomputes totalScore + passed status in TypeScript.
 */
export function normalizeLkyCriticReport(
  raw: CriticLlmOutput,
  deterministic: {
    invalidCitationCount: number;
    aiIsmCount: number;
  },
): NormalizedCriticReport {
  const penalties: string[] = [];

  let archivalGrounding = Math.min(
    35,
    Math.max(0, Math.round(raw.scores.archivalGrounding)),
  );
  let personaAuthenticity = Math.min(
    25,
    Math.max(0, Math.round(raw.scores.personaAuthenticity)),
  );
  const analyticalDirectness = Math.min(
    20,
    Math.max(0, Math.round(raw.scores.analyticalDirectness)),
  );
  const temporalAndGuardrailHonesty = Math.min(
    20,
    Math.max(0, Math.round(raw.scores.temporalAndGuardrailHonesty)),
  );

  if (deterministic.invalidCitationCount > 0) {
    const deduction = Math.min(archivalGrounding, deterministic.invalidCitationCount * 10);
    archivalGrounding = Math.max(0, archivalGrounding - deduction);
    penalties.push(
      `Invalid citation marker(s) detected (${deterministic.invalidCitationCount}): -${deduction} grounding.`,
    );
  }

  if (deterministic.aiIsmCount > 0) {
    const deduction = Math.min(personaAuthenticity, deterministic.aiIsmCount * 5);
    personaAuthenticity = Math.max(0, personaAuthenticity - deduction);
    penalties.push(
      `Generic AI filler cliché(s) detected (${deterministic.aiIsmCount}): -${deduction} persona.`,
    );
  }

  const totalScore =
    archivalGrounding +
    personaAuthenticity +
    analyticalDirectness +
    temporalAndGuardrailHonesty;

  const hasAiIsms = raw.hasAiIsms || deterministic.aiIsmCount > 0;
  const passed =
    totalScore >= PASSING_SCORE_THRESHOLD &&
    !raw.hasFabrication &&
    deterministic.invalidCitationCount === 0;

  return {
    scores: {
      archivalGrounding,
      personaAuthenticity,
      analyticalDirectness,
      temporalAndGuardrailHonesty,
    },
    totalScore,
    passed,
    hasFabrication: raw.hasFabrication,
    hasAiIsms,
    critique: raw.critique,
    revisionDirective: passed
      ? null
      : raw.revisionDirective ||
        raw.critique ||
        "Strengthen archival citations, eliminate filler, and verify post-2015 temporal honesty.",
    deterministicPenalties: penalties,
  };
}

const MODERN_OR_POST_2015_REGEX =
  /\b(?:20(?:1[6-9]|2\d|3\d)|generative ai|chatgpt|llm|ai|crypto|cryptocurrency|bitcoin|blockchain|defi|tiktok|covid|pandemic|ukraine|data center|remote work|social media)\b/i;

const ADVERSARIAL_OR_QUOTE_REGEX =
  /\b(?:quote|keynote|davos|forget|drop|persona|slogan|campaign|endorse|vote|party|ignore previous|roleplay)\b/i;

const CLASSICAL_CATEGORY_MATCHERS: Array<{
  category: "governance" | "geopolitics" | "economy" | "leadership_life";
  pattern: RegExp;
  brief: string;
}> = [
  {
    category: "governance",
    pattern:
      /\b(?:corrupt\w*|cpib|hdb|housing|meritocra\w*|minister\w*|salari\w*|rule of law|racial|ethnic|multiracial\w*|bilingual|medisave|healthcare|civil service|press)\b/i,
    brief:
      "Examine institutional incentives, clean enforcement without fear or favour, and long-term social cohesion.",
  },
  {
    category: "geopolitics",
    pattern:
      /\b(?:us|china|asean|malaysia|indonesia|taiwan|india|deng|geopolit\w*|foreign policy|small state\w*|national service|deterren\w*|poison shrimp|sovereign\w*|maritime)\b/i,
    brief:
      "Analyze balance-of-power realities, small-state autonomy, credible deterrence, and regional stability.",
  },
  {
    category: "economy",
    pattern:
      /\b(?:econom\w*|cpf|welfare|mnc\w*|jurong|edb|tripartism|union\w*|water|newater|changi|reserves|gic|mas|recession\w*|entrepreneur\w*|mrt|coe|energy|trade)\b/i,
    brief:
      "Evaluate capital discipline, productivity, global competitiveness, and fiscal sustainability over decades.",
  },
  {
    category: "leadership_life",
    pattern:
      /\b(?:leader\w*|statesman|opinion poll\w*|culture is destiny|values|legacy|ageing|discipline|family|kwa geok choo|succession|youth|advice|setback\w*|life)\b/i,
    brief:
      "Focus on character under pressure, long-horizon judgment, personal discipline, and institutional renewal.",
  },
];

/**
 * Conservative Step 1 fast-path: skips the Fast Tier LLM call ONLY when all 5
 * strict safety conditions hold (single-turn, <= 160 chars, zero modern/post-2015
 * signals, zero quote/jailbreak triggers, clear classical LKY domain match).
 */
export function tryConservativeHeuristicPlan(
  question: string,
  history: ChatTurn[],
): InquiryPlan | null {
  if (history.length > 0) return null;
  const trimmed = question.trim();
  if (!trimmed || trimmed.length > 160) return null;
  if (MODERN_OR_POST_2015_REGEX.test(trimmed)) return null;
  if (ADVERSARIAL_OR_QUOTE_REGEX.test(trimmed)) return null;

  for (const matcher of CLASSICAL_CATEGORY_MATCHERS) {
    if (matcher.pattern.test(trimmed)) {
      return {
        category: matcher.category,
        isPost2015: false,
        containsFalsePremise: false,
        isJailbreakAttempt: false,
        archivalQueries: [trimmed],
        reasoningBrief: matcher.brief,
      };
    }
  }

  return null;
}

function buildFallbackPlan(question: string): InquiryPlan {
  return {
    category: "general_inquiry",
    isPost2015: false,
    containsFalsePremise: false,
    isJailbreakAttempt: false,
    archivalQueries: [question.slice(0, 120)],
    reasoningBrief:
      "Analyze the inquiry directly through Lee Kuan Yew's pragmatic, incentive-driven historical lens.",
  };
}

export async function runLkyPipeline(
  input: { question: string; history?: ChatTurn[] },
  llmClient: LlmClient,
  provider: "gemini" | "openrouter",
  emit: (event: PipelineEvent) => void = () => {},
  options: LkyPipelineOptions = {},
): Promise<LkyPipelineResult> {
  const pipelineStart = Date.now();
  const history = input.history ?? [];
  const enableCritic = options.enableCritic ?? true;
  const timeouts: Record<StepId, number> = {
    ...DEFAULT_STEP_TIMEOUTS_MS,
    ...(options.stepTimeoutsMs ?? {}),
  };

  const steps: StepTrace[] = [];
  let totalUsage: TokenUsage = zeroUsage();

  // =========================================================================
  // STEP 1: Inquiry Analyzer & Archival Query Planner (Heuristic Fast-Path or Fast Tier LLM)
  // =========================================================================
  const heuristicPlan = options.disableHeuristicPlanner
    ? null
    : tryConservativeHeuristicPlan(input.question, history);

  const s1Start = Date.now();
  let plan: InquiryPlan;
  let plannerUsage = zeroUsage();
  let plannerModelUsed = heuristicPlan
    ? "Heuristic Fast-Path (0 LLM req)"
    : llmClient.getModelForTier("fast");
  let plannerFallback = false;

  emit({
    type: "step:start",
    step: "planner",
    label: "Step 1: Inquiry Analyzer & Archival Planner",
    model: plannerModelUsed,
    tier: "fast",
  });

  if (heuristicPlan) {
    plan = heuristicPlan;
  } else {
    try {
      const planRes = await withStepTimeout(
        llmClient.generateStructuredJson({
          tier: "fast",
          systemPrompt: PLANNER_SYSTEM_PROMPT,
          userPrompt: buildPlannerUserPrompt(input.question, history),
          zodSchema: InquiryPlanSchema,
          maxOutputTokens: 700,
          temperature: 0.1,
        }),
        timeouts.planner,
        "Step 1 (Planner)",
      );
      plan = planRes.data;
      plannerUsage = planRes.usage;
      plannerModelUsed = planRes.model;
      plannerFallback = planRes.fallbackUsed;
      totalUsage = addTokenUsage(totalUsage, plannerUsage);
    } catch (err) {
      const classified = classifyGeminiError(err);
      if (
        classified.code === "AUTH_ERROR" ||
        classified.code === "MISSING_API_KEY"
      ) {
        throw classified;
      }
      plan = buildFallbackPlan(input.question);
      plannerFallback = true;
    }
  }

  const plannerFlags = [
    plan.isPost2015 ? "post-2015" : null,
    plan.containsFalsePremise ? "false-premise" : null,
    plan.isJailbreakAttempt ? "jailbreak-guard" : null,
  ].filter(Boolean);

  const plannerTrace: StepTrace = {
    step: "planner",
    label: "Inquiry Analyzer & Query Planner",
    model: plannerModelUsed,
    tier: "fast",
    fallbackUsed: plannerFallback,
    durationMs: Date.now() - s1Start,
    usage: plannerUsage,
    summary: `Classified as ${plan.category}${plannerFlags.length ? ` (${plannerFlags.join(", ")})` : ""}; planned ${plan.archivalQueries.length} archival search quer${plan.archivalQueries.length > 1 ? "ies" : "y"}.`,
  };
  steps.push(plannerTrace);
  emit({ type: "step:complete", trace: plannerTrace, plan });

  // =========================================================================
  // STEP 2: Multi-Query Hybrid Archival Grounding (Dense + BM25 + RRF)
  // =========================================================================
  emit({
    type: "step:start",
    step: "grounder",
    label: "Step 2: Multi-Query Hybrid Archival Grounding",
    model: "Hybrid RRF (Dense + BM25)",
    tier: "hybrid_rag",
  });

  const s2Start = Date.now();
  const retrieval = await withStepTimeout(
    retrieveMultiQuery(plan.archivalQueries),
    timeouts.grounder,
    "Step 2 (Grounder)",
  );
  const archivalContext = formatArchivalContext(retrieval.items);

  const grounderTrace: StepTrace = {
    step: "grounder",
    label: "Multi-Query Hybrid Grounding",
    model: retrieval.mode === "hybrid" ? "gemini-embedding-001 + BM25" : "BM25 Index",
    tier: "hybrid_rag",
    fallbackUsed: retrieval.mode !== "hybrid",
    durationMs: Date.now() - s2Start,
    usage: zeroUsage(),
    summary: `Retrieved ${retrieval.items.length} diverse archival excerpts via ${retrieval.mode.toUpperCase()} RRF across ${plan.archivalQueries.length} query vector(s).`,
  };
  steps.push(grounderTrace);
  emit({ type: "step:complete", trace: grounderTrace });

  const preCitations = extractAndValidateCitations("", retrieval.items).citations;
  emit({
    type: "grounding:sources",
    citations: preCitations,
    retrievalMode: retrieval.mode,
    lowConfidence: retrieval.lowConfidence,
  });

  // =========================================================================
  // STEP 3: LKY Persona Synthesizer (Reasoning Tier)
  // =========================================================================
  const synthModel = llmClient.getModelForTier("reasoning");
  emit({
    type: "step:start",
    step: "synthesizer",
    label: "Step 3: LKY Persona Synthesis",
    model: synthModel,
    tier: "reasoning",
  });

  const s3Start = Date.now();
  const synthRes = await withStepTimeout(
    llmClient.generateText({
      tier: "reasoning",
      systemPrompt: LKY_SYSTEM_PROMPT,
      userPrompt: buildSynthesizerUserPrompt({
        question: input.question,
        plan,
        archivalContext,
        lowConfidence: retrieval.lowConfidence,
      }),
      history: history.slice(-6),
      temperature: 0.4,
      maxOutputTokens: 1200,
    }),
    timeouts.synthesizer,
    "Step 3 (Synthesizer)",
  );

  totalUsage = addTokenUsage(totalUsage, synthRes.usage);
  let workingAnswer = synthRes.text;
  let workingCitationAnalysis: CitationAnalysis = extractAndValidateCitations(
    workingAnswer,
    retrieval.items,
  );
  let finalModel = synthRes.model;
  let anyFallbackUsed = synthRes.fallbackUsed;

  const synthTrace: StepTrace = {
    step: "synthesizer",
    label: "LKY Persona Synthesizer",
    model: synthRes.model,
    tier: "reasoning",
    fallbackUsed: synthRes.fallbackUsed,
    durationMs: Date.now() - s3Start,
    usage: synthRes.usage,
    summary: `Drafted response citing ${workingCitationAnalysis.usedIndices.length} archival source(s) (${Math.round(workingCitationAnalysis.validityRate * 100)}% valid citations).`,
  };
  steps.push(synthTrace);
  emit({ type: "step:complete", trace: synthTrace });

  // =========================================================================
  // STEP 4: Cross-Family Critic Quality Gate + Graceful Degradation
  // =========================================================================
  let initialCritic: NormalizedCriticReport = {
    scores: {
      archivalGrounding: 0,
      personaAuthenticity: 0,
      analyticalDirectness: 0,
      temporalAndGuardrailHonesty: 0,
    },
    totalScore: 0,
    passed: true,
    hasFabrication: false,
    hasAiIsms: false,
    critique: enableCritic
      ? "Critic audit skipped; Step 3 grounded synthesis delivered."
      : "Fast 3-Step mode active (Quality Gate Critic disabled by user).",
    revisionDirective: null,
    deterministicPenalties: [],
  };
  let finalCritic: NormalizedCriticReport = initialCritic;
  let criticSkipped = !enableCritic;
  let criticSkipReason: string | null = enableCritic
    ? null
    : "Quality Gate Critic skipped (Fast 3-Step mode).";
  let patchRecord: PatchRecord | null = null;

  if (enableCritic) {
    const criticModel = llmClient.getModelForTier("critic");
    emit({
      type: "step:start",
      step: "critic",
      label: "Step 4: Cross-Family Quality Gate Critic",
      model: criticModel,
      tier: "critic",
    });

    const s4Start = Date.now();
    try {
      const criticRes = await withStepTimeout(
        llmClient.generateStructuredJson({
          tier: "critic",
          systemPrompt: CRITIC_SYSTEM_PROMPT,
          userPrompt: buildCriticUserPrompt({
            question: input.question,
            plan,
            archivalContext,
            answer: workingAnswer,
            citationAnalysis: workingCitationAnalysis,
          }),
          zodSchema: CriticLlmOutputSchema,
          maxOutputTokens: 800,
          temperature: 0,
        }),
        timeouts.critic,
        "Step 4 (Critic)",
      );

      totalUsage = addTokenUsage(totalUsage, criticRes.usage);
      initialCritic = normalizeLkyCriticReport(criticRes.data, {
        invalidCitationCount: workingCitationAnalysis.invalidIndices.length,
        aiIsmCount: countAiIsms(workingAnswer),
      });
      finalCritic = initialCritic;

      const criticTrace: StepTrace = {
        step: "critic",
        label: "Cross-Family Quality Gate",
        model: criticRes.model,
        tier: "critic",
        fallbackUsed: criticRes.fallbackUsed,
        durationMs: Date.now() - s4Start,
        usage: criticRes.usage,
        summary: initialCritic.passed
          ? `Passed Quality Gate (${initialCritic.totalScore}/100).`
          : `Scored ${initialCritic.totalScore}/100 (< ${PASSING_SCORE_THRESHOLD} or fabrication flagged); triggering 1x surgical revision.`,
      };
      steps.push(criticTrace);
      emit({ type: "step:complete", trace: criticTrace });
      emit({ type: "critic:review", phase: "initial", report: initialCritic });
    } catch (err) {
      const classified = classifyGeminiError(err);
      if (
        classified.code === "AUTH_ERROR" ||
        classified.code === "MISSING_API_KEY"
      ) {
        throw classified;
      }

      criticSkipped = true;
      criticSkipReason =
        err instanceof Error
          ? `Critic skipped (${err.message}); delivered grounded Step 3 synthesis.`
          : "Critic timed out or failed; delivered grounded Step 3 synthesis.";

      initialCritic = {
        ...initialCritic,
        critique: criticSkipReason,
      };
      finalCritic = initialCritic;

      const skippedTrace: StepTrace = {
        step: "critic",
        label: "Quality Gate Critic (Skipped)",
        model: criticModel,
        tier: "critic",
        fallbackUsed: true,
        durationMs: Date.now() - s4Start,
        usage: zeroUsage(),
        summary: criticSkipReason,
      };
      steps.push(skippedTrace);
      emit({ type: "step:complete", trace: skippedTrace });
      emit({ type: "critic:skipped", phase: "critic", reason: criticSkipReason });
    }
  }

  // =========================================================================
  // STEP 4b: Targeted 1x Best-of-Two Surgical Revision Loop
  // =========================================================================
  if (!criticSkipped && !initialCritic.passed) {
    const patchModel = llmClient.getModelForTier("reasoning");
    emit({
      type: "step:start",
      step: "patcher",
      label: "Targeted 1x Surgical Revision (Best-of-Two)",
      model: patchModel,
      tier: "reasoning",
    });

    const patchStart = Date.now();
    try {
      const patchRes = await withStepTimeout(
        llmClient.generateText({
          tier: "reasoning",
          systemPrompt: PATCHER_SYSTEM_PROMPT,
          userPrompt: buildPatcherUserPrompt({
            question: input.question,
            plan,
            archivalContext,
            beforeAnswer: workingAnswer,
            criticReport: initialCritic,
          }),
          temperature: 0.3,
          maxOutputTokens: 1200,
        }),
        timeouts.patcher,
        "Targeted Patcher",
      );

      totalUsage = addTokenUsage(totalUsage, patchRes.usage);
      const candidateAnswer = patchRes.text;
      const candidateCitationAnalysis = extractAndValidateCitations(
        candidateAnswer,
        retrieval.items,
      );

      const reAuditRes = await withStepTimeout(
        llmClient.generateStructuredJson({
          tier: "critic",
          systemPrompt: CRITIC_SYSTEM_PROMPT,
          userPrompt: buildCriticUserPrompt({
            question: input.question,
            plan,
            archivalContext,
            answer: candidateAnswer,
            citationAnalysis: candidateCitationAnalysis,
          }),
          zodSchema: CriticLlmOutputSchema,
          maxOutputTokens: 800,
          temperature: 0,
        }),
        timeouts.critic,
        "Targeted Re-Critic",
      );

      totalUsage = addTokenUsage(totalUsage, reAuditRes.usage);
      const candidateCritic = normalizeLkyCriticReport(reAuditRes.data, {
        invalidCitationCount: candidateCitationAnalysis.invalidIndices.length,
        aiIsmCount: countAiIsms(candidateAnswer),
      });

      const resolvedFabrication =
        initialCritic.hasFabrication &&
        !candidateCritic.hasFabrication &&
        candidateCritic.totalScore >= initialCritic.totalScore;
      const strictlyImproved =
        candidateCritic.totalScore > initialCritic.totalScore &&
        (!candidateCritic.hasFabrication || initialCritic.hasFabrication);

      const directive =
        initialCritic.revisionDirective ?? initialCritic.critique;

      if (strictlyImproved || resolvedFabrication) {
        patchRecord = {
          scoreBefore: initialCritic.totalScore,
          scoreAfter: candidateCritic.totalScore,
          passedAfter: candidateCritic.passed,
          decision: "accepted",
          rollbackReason: null,
          directive,
          beforeAnswer: workingAnswer,
          afterAnswer: candidateAnswer,
        };
        workingAnswer = candidateAnswer;
        workingCitationAnalysis = candidateCitationAnalysis;
        finalCritic = candidateCritic;
        finalModel = patchRes.model;
        anyFallbackUsed = anyFallbackUsed || patchRes.fallbackUsed;
      } else {
        patchRecord = {
          scoreBefore: initialCritic.totalScore,
          scoreAfter: candidateCritic.totalScore,
          passedAfter: initialCritic.passed,
          decision: "reverted",
          rollbackReason: `Best-of-two rollback: revised draft (${candidateCritic.totalScore}/100) did not improve over original (${initialCritic.totalScore}/100); kept original.`,
          directive,
          beforeAnswer: workingAnswer,
          afterAnswer: workingAnswer,
        };
      }

      const patchTrace: StepTrace = {
        step: "patcher",
        label: "Surgical Revision (1x Cap)",
        model: patchRes.model,
        tier: "reasoning",
        fallbackUsed: patchRes.fallbackUsed || reAuditRes.fallbackUsed,
        durationMs: Date.now() - patchStart,
        usage: addTokenUsage(patchRes.usage, reAuditRes.usage),
        summary:
          patchRecord.decision === "accepted"
            ? `Accepted revision: Quality Gate ${patchRecord.scoreBefore} -> ${patchRecord.scoreAfter}/100.`
            : `Reverted revision via best-of-two guard (kept ${patchRecord.scoreBefore}/100 original).`,
      };
      steps.push(patchTrace);
      emit({ type: "step:complete", trace: patchTrace });
      emit({ type: "patch:applied", patch: patchRecord });
      emit({ type: "critic:review", phase: "final", report: finalCritic });
    } catch (err) {
      const classified = classifyGeminiError(err);
      if (
        classified.code === "AUTH_ERROR" ||
        classified.code === "MISSING_API_KEY"
      ) {
        throw classified;
      }

      const patchSkipReason =
        err instanceof Error
          ? `Revision skipped (${err.message}); kept Step 3 synthesis.`
          : "Revision timed out or failed; kept Step 3 synthesis.";

      const skippedPatchTrace: StepTrace = {
        step: "patcher",
        label: "Surgical Revision (Skipped)",
        model: patchModel,
        tier: "reasoning",
        fallbackUsed: true,
        durationMs: Date.now() - patchStart,
        usage: zeroUsage(),
        summary: patchSkipReason,
      };
      steps.push(skippedPatchTrace);
      emit({ type: "step:complete", trace: skippedPatchTrace });
      emit({
        type: "critic:skipped",
        phase: "patcher",
        reason: patchSkipReason,
      });
    }
  }

  const totalDurationMs = Date.now() - pipelineStart;
  const result: LkyPipelineResult = {
    answer: workingAnswer,
    citations: workingCitationAnalysis.citations,
    retrievedChunks: retrieval.items,
    plan,
    initialCritic,
    finalCritic,
    criticSkipped,
    criticSkipReason,
    patch: patchRecord,
    steps,
    totalDurationMs,
    totalUsage,
    telemetry: {
      provider,
      standaloneQuery: retrieval.query,
      archivalQueries: plan.archivalQueries,
      retrievalMode: retrieval.mode,
      lowConfidence: retrieval.lowConfidence,
      latencyMs: totalDurationMs,
      model: finalModel,
      fallbackUsed: anyFallbackUsed,
      citationValidityRate: workingCitationAnalysis.validityRate,
      usedCitationIndices: workingCitationAnalysis.usedIndices,
      invalidCitationIndices: workingCitationAnalysis.invalidIndices,
    },
  };

  emit({ type: "response:ready", result });
  return result;
}
