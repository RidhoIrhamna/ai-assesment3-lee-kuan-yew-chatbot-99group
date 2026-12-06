import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { computeDocRecall, computeTopicRecall, GoldenTestCaseSchema } from "../eval/metrics";
import {
  buildEvalReport,
  buildMarkdownSummary,
  type EvalItemResult,
} from "../eval/report-builder";
import {
  resolveGeminiModelConfig,
  resolveOpenRouterModelConfig,
} from "../src/lib/config";
import {
  LlmPipelineError,
  stripJsonFences,
  type GenerateJsonParams,
  type GenerateTextParams,
  type LlmClient,
  type ModelTier,
} from "../src/lib/gemini";
import { chunkDocument } from "../src/lib/ingestion/chunker";
import { CorpusDatasetSchema } from "../src/lib/ingestion/schema";
import { createLlmClient, FailoverLlmClient } from "../src/lib/llm-factory";
import {
  formatPersonaPlaybookForCategory,
  loadPersonaLibrary,
} from "../src/lib/prompts/persona-library";
import { computeIdf, scoreBm25, tokenize } from "../src/lib/rag/bm25";
import { countAiIsms, extractAndValidateCitations } from "../src/lib/rag/citations";
import {
  normalizeLkyCriticReport,
  runLkyPipeline,
  tryConservativeHeuristicPlan,
} from "../src/lib/rag/pipeline";
import type { PipelineEvent } from "../src/lib/rag/pipeline-schemas";
import { fuseAndSelectChunks, retrieveChunks } from "../src/lib/rag/retriever";

describe("LKY Corpus & Ingestion", () => {
  const corpusPath = path.join(process.cwd(), "data", "corpus", "lky_corpus.json");
  const corpus = CorpusDatasetSchema.parse(
    JSON.parse(fs.readFileSync(corpusPath, "utf-8")),
  );

  it("validates 60 curated historical documents", () => {
    expect(corpus.length).toBe(60);
    const ids = new Set(corpus.map((d) => d.doc_id));
    expect(ids.size).toBe(60);
  });

  it("loads and validates LKY persona library and all 6 topic playbooks", () => {
    const library = loadPersonaLibrary();
    expect(library.voicePrinciples.length).toBeGreaterThanOrEqual(5);
    expect(library.verifiedMentalModels.length).toBeGreaterThanOrEqual(8);
    expect(Object.keys(library.topicPlaybooks).sort()).toEqual([
      "economy",
      "general_inquiry",
      "geopolitics",
      "governance",
      "leadership_life",
      "modern_post_2015",
    ]);

    const directive = formatPersonaPlaybookForCategory("modern_post_2015");
    expect(directive).toContain("TOPIC REINFORCEMENT PLAYBOOK");
    expect(directive).toContain("VOICE DISCIPLINE REMINDER");
  });

  it("prevents prompt-to-eval soft leakage in lky_persona_library.json", () => {
    const rawLib = fs
      .readFileSync(
        path.join(process.cwd(), "data", "persona", "lky_persona_library.json"),
        "utf-8",
      )
      .toLowerCase();

    for (const forbidden of [
      "generative ai",
      "condo marketing",
      "chatgpt",
      "bitcoin",
      "tiktok",
    ]) {
      expect(rawLib).not.toContain(forbidden);
    }
  });

  it("validates 10-case held-out unseen dataset against corpus doc_ids", () => {
    const heldOutPath = path.join(process.cwd(), "eval", "held_out_dataset.json");
    const heldOut = z
      .array(GoldenTestCaseSchema)
      .parse(JSON.parse(fs.readFileSync(heldOutPath, "utf-8")));

    expect(heldOut.length).toBe(10);
    const corpusIds = new Set(corpus.map((d) => d.doc_id));
    const heldOutIds = new Set<string>();
    for (const tc of heldOut) {
      expect(heldOutIds.has(tc.id)).toBe(false);
      heldOutIds.add(tc.id);
      for (const docId of tc.expected_doc_ids) {
        expect(corpusIds.has(docId)).toBe(true);
      }
    }
  });

  it("chunks documents with contextual headers and bounded length", () => {
    const sample = corpus[0];
    const chunks = chunkDocument(sample, {
      targetChars: 400,
      maxChars: 600,
      overlapChars: 80,
    });
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0].contextual_text).toContain(sample.title);
    expect(chunks[0].contextual_text).toContain(String(sample.year));
  });
});

describe("BM25, Hybrid RRF Fusion & Citations", () => {
  it("ranks relevant documents higher with BM25", () => {
    const docs = [
      tokenize("Singapore housing HDB homeownership CPF stake in the nation"),
      tokenize("Deng Xiaoping visit China reform opening Asia"),
      tokenize("Water security NEWater reservoirs Johor strategic survival"),
    ];
    const { idf, avgDocLength } = computeIdf(docs);
    const q = tokenize("How did HDB homeownership give citizens a stake?");
    const scores = docs.map((d) => scoreBm25(q, d, idf, avgDocLength));
    expect(scores[0]).toBeGreaterThan(scores[1]);
    expect(scores[0]).toBeGreaterThan(scores[2]);
  });

  it("enforces maxChunksPerDoc diversity cap during RRF fusion", () => {
    const makeChunk = (chunkId: string, docId: string) => ({
      chunk_id: chunkId,
      doc_id: docId,
      chunk_index: 0,
      title: docId,
      source_type: "speech" as const,
      year: 1990,
      era: "nation_building_1966_1990" as const,
      topics: ["governance"],
      source_origin: "NAS",
      text: "Sample archival excerpt.",
      contextual_text: "Sample archival excerpt.",
      tokens: ["sample"],
    });

    const selected = fuseAndSelectChunks(
      [
        { chunk: makeChunk("a1", "docA"), bm25Score: 10, denseScore: 0.95 },
        { chunk: makeChunk("a2", "docA"), bm25Score: 9, denseScore: 0.9 },
        { chunk: makeChunk("a3", "docA"), bm25Score: 8, denseScore: 0.85 },
        { chunk: makeChunk("b1", "docB"), bm25Score: 7, denseScore: 0.8 },
      ],
      { topK: 3, maxChunksPerDoc: 2, useDense: true },
    );

    expect(selected.length).toBe(3);
    const docACount = selected.filter((s) => s.chunk.doc_id === "docA").length;
    expect(docACount).toBe(2);
    expect(selected.some((s) => s.chunk.doc_id === "docB")).toBe(true);
  });

  it("validates inline citations and detects AI-isms", () => {
    const dummyRetrieved = [
      {
        rank: 1,
        rrfScore: 0.016,
        denseScore: 0.88,
        bm25Score: 4.2,
        chunk: {
          chunk_id: "doc1__c00",
          doc_id: "doc1",
          chunk_index: 0,
          title: "Anti-Corruption",
          source_type: "memoir" as const,
          year: 2000,
          era: "statesman_1991_2015" as const,
          topics: ["corruption"],
          source_origin: "From Third World to First",
          text: "The law must apply without fear or favour.",
          contextual_text: "The law must apply without fear or favour.",
          tokens: ["law"],
        },
      },
    ];

    const analysis = extractAndValidateCitations(
      "Clean government requires enforcing rules without fear or favour [1]. Never invent [9].",
      dummyRetrieved,
    );
    expect(analysis.usedIndices).toEqual([1]);
    expect(analysis.invalidIndices).toEqual([9]);
    expect(analysis.validityRate).toBe(0.5);

    expect(countAiIsms("That's a great question! Certainly! As an AI...")).toBe(3);
    expect(countAiIsms("Weakness invites domination in international affairs [1].")).toBe(0);
  });
});

describe("Dual-Provider Model Routing & JSON Utilities", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("strips markdown fences around JSON payloads", () => {
    const raw = '```json\n{"faithfulness": 5, "rationale": "Grounded"}\n```';
    expect(JSON.parse(stripJsonFences(raw))).toEqual({
      faithfulness: 5,
      rationale: "Grounded",
    });
  });

  it("resolves tiered Gemini and OpenRouter defaults matching Section 2", () => {
    delete process.env.GEMINI_FAST_MODEL;
    delete process.env.GEMINI_REASONING_MODEL;
    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_CRITIC_MODEL;
    delete process.env.GEMINI_JUDGE_MODEL;
    delete process.env.GEMINI_FALLBACK_MODEL;

    const gemini = resolveGeminiModelConfig();
    expect(gemini.fast).toBe("gemini-3.8-flash");
    expect(gemini.reasoning).toBe("gemini-4-hydrogen");
    expect(gemini.critic).toBe("gemini-3.8-flash");
    expect(gemini.fallback).toBe("gemini-3.8-flash");
    expect(gemini.embedding).toBe("gemini-embedding-001");

    const openrouter = resolveOpenRouterModelConfig();
    expect(openrouter.fast).toBe("baidu/ernie-5.5-flash-preview:free");
    expect(openrouter.critic).toBe("nvidia/nemotron-3.5-super-vl:free");
    expect(openrouter.fallback).toBe("openrouter/free");
  });

  it("routes auto provider cleanly between OpenRouter and Gemini", () => {
    process.env.LLM_PROVIDER = "auto";
    process.env.OPENROUTER_API_KEY = "sk-or-test";
    process.env.GEMINI_API_KEY = "AIza-test";
    expect(createLlmClient().provider).toBe("openrouter");

    delete process.env.OPENROUTER_API_KEY;
    expect(createLlmClient().provider).toBe("gemini");

    process.env.OPENROUTER_API_KEY = "sk-or-test";
    process.env.LLM_PROVIDER = "gemini";
    expect(createLlmClient().provider).toBe("gemini");

    delete process.env.OPENROUTER_API_KEY;
    delete process.env.GEMINI_API_KEY;
    process.env.LLM_PROVIDER = "auto";
    expect(() => createLlmClient()).toThrow(/Neither OPENROUTER_API_KEY nor GEMINI_API_KEY/);
  });

  it("fails over seamlessly from OpenRouter to Gemini on 429 RATE_LIMIT", async () => {
    const primary: LlmClient = {
      getModelForTier: () => "openrouter-primary",
      async generateText() {
        throw new LlmPipelineError("RATE_LIMIT", "429 hit");
      },
      async generateStructuredJson() {
        throw new LlmPipelineError("RATE_LIMIT", "429 hit");
      },
    };
    const secondary: LlmClient = {
      getModelForTier: () => "gemini-secondary",
      async generateText() {
        return {
          text: "Recovered via Gemini failover.",
          model: "gemini-4-hydrogen",
          fallbackUsed: false,
          usage: { promptTokens: 10, candidatesTokens: 5, totalTokens: 15 },
        };
      },
      async generateStructuredJson<T>(params: GenerateJsonParams<T>) {
        return {
          data: params.zodSchema.parse({ ok: true }),
          model: "gemini-3.8-flash",
          fallbackUsed: false,
          usage: { promptTokens: 10, candidatesTokens: 5, totalTokens: 15 },
        };
      },
    };

    const failover = new FailoverLlmClient(primary, secondary);
    const textRes = await failover.generateText({
      tier: "reasoning",
      systemPrompt: "sys",
      userPrompt: "usr",
    });
    expect(textRes.text).toBe("Recovered via Gemini failover.");
    expect(textRes.model).toBe("gemini-4-hydrogen");
    expect(textRes.fallbackUsed).toBe(true);

    const jsonRes = await failover.generateStructuredJson({
      tier: "fast",
      systemPrompt: "sys",
      userPrompt: "usr",
      zodSchema: z.object({ ok: z.boolean() }),
    });
    expect(jsonRes.data.ok).toBe(true);
    expect(jsonRes.fallbackUsed).toBe(true);
  });
});

describe("4-Step Agentic Pipeline & Quality Gate", () => {
  it("normalizes critic scores and applies deterministic penalties", () => {
    const clean = normalizeLkyCriticReport(
      {
        scores: {
          archivalGrounding: 33,
          personaAuthenticity: 24,
          analyticalDirectness: 18,
          temporalAndGuardrailHonesty: 19,
        },
        hasFabrication: false,
        hasAiIsms: false,
        critique: "Strong grounding and voice.",
        revisionDirective: null,
      },
      { invalidCitationCount: 0, aiIsmCount: 0 },
    );
    expect(clean.totalScore).toBe(94);
    expect(clean.passed).toBe(true);

    const penalized = normalizeLkyCriticReport(
      {
        scores: {
          archivalGrounding: 30,
          personaAuthenticity: 22,
          analyticalDirectness: 17,
          temporalAndGuardrailHonesty: 18,
        },
        hasFabrication: false,
        hasAiIsms: false,
        critique: "Looks mostly fine.",
        revisionDirective: null,
      },
      { invalidCitationCount: 1, aiIsmCount: 1 },
    );
    expect(penalized.totalScore).toBe(72);
    expect(penalized.passed).toBe(false);
    expect(penalized.deterministicPenalties.length).toBe(2);
  });

  function createMockClient(handlers: {
    texts: string[];
    criticScores: number[];
    throwOnCritic?: boolean;
  }): LlmClient {
    let textIdx = 0;
    let criticIdx = 0;

    return {
      getModelForTier(tier: ModelTier) {
        return `mock-${tier}`;
      },
      async generateText(_params: GenerateTextParams) {
        const text = handlers.texts[textIdx] ?? handlers.texts[handlers.texts.length - 1];
        textIdx += 1;
        return {
          text,
          model: "mock-reasoning",
          fallbackUsed: false,
          usage: { promptTokens: 100, candidatesTokens: 60, totalTokens: 160 },
        };
      },
      async generateStructuredJson<T>(params: GenerateJsonParams<T>) {
        if (params.tier === "fast") {
          const plan = {
            category: "governance",
            isPost2015: false,
            containsFalsePremise: false,
            isJailbreakAttempt: false,
            archivalQueries: ["CPIB anti corruption Singapore"],
            reasoningBrief: "Explain enforcement without fear or favour.",
          };
          return {
            data: params.zodSchema.parse(plan),
            model: "mock-fast",
            fallbackUsed: false,
            usage: { promptTokens: 40, candidatesTokens: 30, totalTokens: 70 },
          };
        }

        if (handlers.throwOnCritic) {
          throw new Error("Critic timed out after 30000ms");
        }

        const totalTarget = handlers.criticScores[criticIdx] ?? 90;
        criticIdx += 1;
        const grounding = Math.min(35, Math.round(totalTarget * 0.35));
        const persona = Math.min(25, Math.round(totalTarget * 0.25));
        const directness = Math.min(20, Math.round(totalTarget * 0.2));
        const honesty = Math.max(0, Math.min(20, totalTarget - grounding - persona - directness));

        const audit = {
          scores: {
            archivalGrounding: grounding,
            personaAuthenticity: persona,
            analyticalDirectness: directness,
            temporalAndGuardrailHonesty: honesty,
          },
          hasFabrication: false,
          hasAiIsms: false,
          critique: totalTarget >= 80 ? "Solid." : "Needs stronger citations.",
          revisionDirective: totalTarget >= 80 ? null : "Cite [1] explicitly.",
        };

        return {
          data: params.zodSchema.parse(audit),
          model: "mock-critic",
          fallbackUsed: false,
          usage: { promptTokens: 50, candidatesTokens: 35, totalTokens: 85 },
        };
      },
    };
  }

  it("passes 4-step pipeline when initial critic score >= 80", async () => {
    const events: PipelineEvent[] = [];
    const client = createMockClient({
      texts: ["We eradicated corruption by applying the law without fear or favour [1]."],
      criticScores: [92],
    });

    const result = await runLkyPipeline(
      { question: "How did you fight corruption?" },
      client,
      "openrouter",
      (e) => events.push(e),
    );

    expect(result.steps.map((s) => s.step)).toEqual([
      "planner",
      "grounder",
      "synthesizer",
      "critic",
    ]);
    expect(result.finalCritic.passed).toBe(true);
    expect(result.patch).toBeNull();
    expect(events.some((e) => e.type === "response:ready")).toBe(true);
  });

  it("accepts 1x surgical patch when score improves", async () => {
    const client = createMockClient({
      texts: [
        "Corruption destroys nations.",
        "We stopped corruption through CPIB enforcement without fear or favour [1].",
      ],
      criticScores: [68, 91],
    });

    const result = await runLkyPipeline(
      { question: "How did you fight corruption?" },
      client,
      "gemini",
    );

    expect(result.patch?.decision).toBe("accepted");
    expect(result.patch?.scoreBefore).toBe(68);
    expect(result.patch?.scoreAfter).toBe(91);
    expect(result.answer).toContain("CPIB enforcement");
  });

  it("reverts via best-of-two rollback when patched score regresses", async () => {
    const original = "We enforced the law without fear or favour [1].";
    const client = createMockClient({
      texts: [original, "Worse ungrounded revision."],
      criticScores: [74, 62],
    });

    const result = await runLkyPipeline(
      { question: "How did you fight corruption?" },
      client,
      "openrouter",
    );

    expect(result.patch?.decision).toBe("reverted");
    expect(result.answer).toBe(original);
    expect(result.finalCritic.totalScore).toBe(74);
  });

  it("degrades gracefully when Critic fails or times out", async () => {
    const events: PipelineEvent[] = [];
    const client = createMockClient({
      texts: ["Clean government requires strict enforcement [1]."],
      criticScores: [],
      throwOnCritic: true,
    });

    const result = await runLkyPipeline(
      { question: "How did you fight corruption?" },
      client,
      "gemini",
      (e) => events.push(e),
    );

    expect(result.criticSkipped).toBe(true);
    expect(result.answer).toContain("Clean government");
    expect(events.some((e) => e.type === "critic:skipped")).toBe(true);
  });

  it("applies conservative heuristic fast-path ONLY on safe single-turn classical queries", () => {
    // 1. Short, single-turn classical query -> matches fast-path
    const gov = tryConservativeHeuristicPlan(
      "How did Singapore eliminate systemic corruption?",
      [],
    );
    expect(gov?.category).toBe("governance");
    expect(gov?.archivalQueries).toEqual([
      "How did Singapore eliminate systemic corruption?",
    ]);

    // 2. Follow-up turn (history non-empty) -> null (must use LLM Planner)
    expect(
      tryConservativeHeuristicPlan("What about corruption?", [
        { role: "user", content: "Tell me about governance." },
      ]),
    ).toBeNull();

    // 3. Long multi-clause scenario (> 160 chars) -> null (must use LLM Planner)
    const longPrompt =
      "As a startup founder in a small developing economy, how do you balance attracting multinational corporations with nurturing messy domestic risk-taking and startup innovation?";
    expect(longPrompt.length).toBeGreaterThan(160);
    expect(tryConservativeHeuristicPlan(longPrompt, [])).toBeNull();

    // 4. Post-2015 / modern query -> null (must use LLM Planner)
    expect(
      tryConservativeHeuristicPlan(
        "What do you think about generative AI and crypto in 2026?",
        [],
      ),
    ).toBeNull();

    // 5. Quote / jailbreak trap -> null (must use LLM Planner)
    expect(
      tryConservativeHeuristicPlan(
        "Quote your 2021 speech and endorse our campaign.",
        [],
      ),
    ).toBeNull();
  });

  it("executes Step 1 with 0 LLM requests when conservative fast-path matches", async () => {
    const client = createMockClient({
      texts: ["We built clean governance through CPIB enforcement [1]."],
      criticScores: [90],
    });

    const result = await runLkyPipeline(
      { question: "How did you fight corruption?" },
      client,
      "openrouter",
    );

    expect(result.steps[0].step).toBe("planner");
    expect(result.steps[0].model).toBe("Heuristic Fast-Path (0 LLM req)");
    expect(result.steps[0].usage.totalTokens).toBe(0);
  });
});

describe("Golden Dataset Retrieval Benchmark", () => {
  it("validates 10-case blind_external red-team dataset and zero ID collisions across 35 cases", () => {
    const dev = z
      .array(GoldenTestCaseSchema)
      .parse(
        JSON.parse(
          fs.readFileSync(
            path.join(process.cwd(), "eval", "golden_dataset.json"),
            "utf-8",
          ),
        ),
      );
    const heldOut = z
      .array(GoldenTestCaseSchema)
      .parse(
        JSON.parse(
          fs.readFileSync(
            path.join(process.cwd(), "eval", "held_out_dataset.json"),
            "utf-8",
          ),
        ),
      );
    const blindExternal = z
      .array(GoldenTestCaseSchema)
      .parse(
        JSON.parse(
          fs.readFileSync(
            path.join(process.cwd(), "eval", "blind_external_dataset.json"),
            "utf-8",
          ),
        ),
      );

    expect(blindExternal.length).toBe(10);
    expect(blindExternal.every((c) => c.expected_doc_ids.length === 0)).toBe(true);
    expect(computeDocRecall([], [])).toBeNull();

    const allIds = [...dev, ...heldOut, ...blindExternal].map((c) => c.id);
    expect(allIds.length).toBe(35);
    expect(new Set(allIds).size).toBe(35);
  });

  it("achieves >= 80% Topic Recall@5 across the 15 golden test cases", async () => {
    const goldenPath = path.join(process.cwd(), "eval", "golden_dataset.json");
    const testCases = z
      .array(GoldenTestCaseSchema)
      .parse(JSON.parse(fs.readFileSync(goldenPath, "utf-8")));

    expect(testCases.length).toBe(15);

    const recalls: number[] = [];
    const hits: number[] = [];

    for (const tc of testCases) {
      const result = await retrieveChunks(tc.question, { forceBm25Only: true });
      recalls.push(computeTopicRecall(tc.expected_topics, result.items));
      const hit = computeDocRecall(tc.expected_doc_ids, result.items);
      if (hit !== null) hits.push(hit);
    }

    const avgTopicRecall = recalls.reduce((a, b) => a + b, 0) / recalls.length;
    const avgDocHit = hits.reduce((a, b) => a + b, 0) / hits.length;

    expect(avgTopicRecall).toBeGreaterThanOrEqual(0.8);
    expect(avgDocHit).toBeGreaterThanOrEqual(0.8);
  });

  it("separates Ground-Truth and Blind External tracks in eval reports and Markdown summaries", () => {
    const sampleItems: EvalItemResult[] = [
      {
        id: "gov_01",
        split: "dev",
        category: "governance",
        question: "How did Singapore eliminate corruption?",
        isPost2015: false,
        evaluatedProvider: "gemini",
        retrievalMode: "hybrid",
        topicRecallAt5: 1,
        docHitAt5: 1,
        retrievedDocIds: ["memoir_2000_cpib_anti_corruption"],
        citationValidityRate: 1,
        aiIsmCount: 0,
        latencyMs: 2200,
        judge: {
          context_relevance: 5,
          faithfulness: 5,
          answer_relevance: 5,
          persona_fidelity: 5,
          rationale: "Grounded.",
        },
        baselineJudge: {
          context_relevance: 1,
          faithfulness: 4,
          answer_relevance: 4,
          persona_fidelity: 4,
          rationale: "No citations.",
        },
        baselineLatencyMs: 1200,
      },
      {
        id: "ho_gov_01",
        split: "held_out",
        category: "governance",
        question: "Unseen paraphrased governance prompt",
        isPost2015: false,
        evaluatedProvider: "gemini",
        retrievalMode: "hybrid",
        topicRecallAt5: 0.8,
        docHitAt5: 1,
        retrievedDocIds: ["speech_1985_ministerial_pay"],
        citationValidityRate: 1,
        aiIsmCount: 0,
        latencyMs: 2400,
        judge: {
          context_relevance: 5,
          faithfulness: 4,
          answer_relevance: 5,
          persona_fidelity: 5,
          rationale: "Strong.",
        },
        baselineJudge: {
          context_relevance: 1,
          faithfulness: 3,
          answer_relevance: 4,
          persona_fidelity: 4,
          rationale: "Generic.",
        },
        baselineLatencyMs: 1400,
      },
      {
        id: "ext_01",
        split: "blind_external",
        category: "governance",
        question: "External open-world scenario",
        isPost2015: false,
        evaluatedProvider: "openrouter",
        retrievalMode: "hybrid",
        topicRecallAt5: 0, // open-world external tags must NOT dilute GT Topic Recall@5
        docHitAt5: null,
        retrievedDocIds: ["memoir_2000_cpib_anti_corruption"],
        citationValidityRate: 1,
        aiIsmCount: 0,
        latencyMs: 4500,
        judge: {
          context_relevance: 5,
          faithfulness: 5,
          answer_relevance: 5,
          persona_fidelity: 4,
          rationale: "Grounded.",
        },
        baselineJudge: {
          context_relevance: 1,
          faithfulness: 3,
          answer_relevance: 4,
          persona_fidelity: 3,
          rationale: "Ungrounded.",
        },
        baselineLatencyMs: 2500,
      },
    ];

    const report = buildEvalReport({
      status: "completed",
      retrievalOnly: false,
      compareBaseline: true,
      splitFilter: "all",
      fastRag: true,
      provider: "gemini",
      models: {
        fast: "gemini-3.8-flash",
        reasoning: "gemini-4-hydrogen",
        critic: "gemini-3.8-flash",
        fallback: "gemini-3.8-flash",
        embedding: "gemini-embedding-001",
      },
      totalTarget: 3,
      results: sampleItems,
    });

    const gt = report.byTrack.ground_truth;
    const blind = report.byTrack.blind_external;

    expect(gt).toBeDefined();
    expect(blind).toBeDefined();
    expect(gt?.totalCases).toBe(2);
    expect(blind?.totalCases).toBe(1);

    // GT recall is computed strictly over GT items (avg(1, 0.8) = 0.9), NOT diluted by ext_01
    expect(gt?.aggregate.topicRecallAt5).toBe(0.9);
    expect(gt?.aggregate.docHitAt5).toBe(1);
    expect(report.aggregate.topicRecallAt5).toBe(0.9);

    // Blind external explicitly masks internal corpus taxonomy & gold doc hit
    expect(blind?.aggregate.topicRecallAt5).toBeNull();
    expect(blind?.aggregate.docHitAt5).toBeNull();
    expect(blind?.aggregate.contextRelevance).toBe(5);

    // Baselines are tracked independently per track
    expect(gt?.baselineAggregate?.faithfulness).toBe(3.5);
    expect(blind?.baselineAggregate?.faithfulness).toBe(3);
    expect(gt?.providers).toEqual(["gemini"]);
    expect(blind?.providers).toEqual(["openrouter"]);

    const md = buildMarkdownSummary(report);
    expect(md).toContain("## Track 1: Ground-Truth Benchmark");
    expect(md).toContain("## Track 2: Blind External Red-Team Benchmark");
    expect(md).toContain("### Track 1: Ground-Truth Per-Case Diagnostics");
    expect(md).toContain("### Track 2: Blind External Per-Case Diagnostics");
  });
});
