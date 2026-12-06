import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { config as loadDotenv } from "dotenv";
import { z } from "zod";
import { LlmPipelineError } from "../src/lib/gemini";
import {
  getProviderStatus,
  isAnyLlmConfigured,
  type LlmProvider,
} from "../src/lib/llm-factory";
import { countAiIsms, extractAndValidateCitations } from "../src/lib/rag/citations";
import { askLKY, askLKYBaseline } from "../src/lib/rag/engine";
import { retrieveChunks } from "../src/lib/rag/retriever";
import {
  computeDocRecall,
  computeTopicRecall,
  GoldenTestCaseSchema,
  judgePairwiseComparison,
  judgeResponse,
  type GoldenTestCase,
  type JudgeScores,
} from "./metrics";
import {
  buildEvalReport,
  buildMarkdownSummary,
  type EvalItemResult,
  type EvalSplit,
  type ModelConfigSnapshot,
} from "./report-builder";

loadDotenv({ path: path.join(process.cwd(), ".env.local") });

const DEV_GOLDEN_PATH = path.join(process.cwd(), "eval", "golden_dataset.json");
const HELD_OUT_PATH = path.join(process.cwd(), "eval", "held_out_dataset.json");
const BLIND_EXTERNAL_PATH = path.join(
  process.cwd(),
  "eval",
  "blind_external_dataset.json",
);
const RESULTS_DIR = path.join(process.cwd(), "eval", "results");
const REPORT_JSON_PATH = path.join(RESULTS_DIR, "eval_report.json");
const SUMMARY_MD_PATH = path.join(RESULTS_DIR, "EVAL_SUMMARY.md");

interface SplitTestCase extends GoldenTestCase {
  split: EvalSplit;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseIntArg(flag: string): number | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return undefined;
  const val = Number.parseInt(process.argv[idx + 1] ?? "", 10);
  return Number.isNaN(val) || val < 0 ? undefined : val;
}

function parseSplitArg(): EvalSplit | "all" {
  const idx = process.argv.indexOf("--split");
  const raw = idx !== -1 ? (process.argv[idx + 1] ?? "").trim() : "all";
  if (raw === "dev" || raw === "held_out" || raw === "blind_external") {
    return raw;
  }
  return "all";
}

function persistReport(params: {
  status: "in_progress" | "completed";
  retrievalOnly: boolean;
  compareBaseline: boolean;
  splitFilter: string;
  fastRag: boolean;
  provider: string;
  models: ModelConfigSnapshot;
  totalTarget: number;
  results: EvalItemResult[];
}) {
  const report = buildEvalReport(params);

  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  fs.writeFileSync(REPORT_JSON_PATH, JSON.stringify(report, null, 2), "utf-8");
  fs.writeFileSync(SUMMARY_MD_PATH, buildMarkdownSummary(report), "utf-8");
  return report;
}

function loadSplitFile(filePath: string, split: EvalSplit): SplitTestCase[] {
  if (!fs.existsSync(filePath)) return [];
  return z
    .array(GoldenTestCaseSchema)
    .parse(JSON.parse(fs.readFileSync(filePath, "utf-8")))
    .map((c): SplitTestCase => ({ ...c, split }));
}

function parseProviderArg(): LlmProvider {
  const idx = process.argv.indexOf("--provider");
  const raw = idx !== -1 ? (process.argv[idx + 1] ?? "").trim().toLowerCase() : "auto";
  if (raw === "openrouter" || raw === "gemini") return raw;
  return "auto";
}

async function withRateLimitRetry<T>(
  fn: () => Promise<T>,
  label: string,
): Promise<T> {
  const backoffsMs = [15000, 30000, 60000];
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      const isRateLimit =
        err instanceof LlmPipelineError && err.code === "RATE_LIMIT";
      if (!isRateLimit || attempt >= backoffsMs.length) {
        throw err;
      }
      const waitMs = backoffsMs[attempt];
      attempt += 1;
      console.warn(
        `  [rate-limit] ${label} hit 429; waiting ${Math.round(waitMs / 1000)}s before retry ${attempt}/${backoffsMs.length}...`,
      );
      await sleep(waitMs);
    }
  }
}

function loadResumeItems(
  targetIds: Set<string>,
): Map<string, EvalItemResult> {
  const map = new Map<string, EvalItemResult>();
  if (!fs.existsSync(REPORT_JSON_PATH)) return map;
  try {
    const existing = JSON.parse(fs.readFileSync(REPORT_JSON_PATH, "utf-8")) as {
      provider?: string;
      items?: EvalItemResult[];
    };
    for (const item of existing.items ?? []) {
      if (item?.id && targetIds.has(item.id) && item.judge) {
        map.set(item.id, {
          ...item,
          evaluatedProvider: item.evaluatedProvider ?? existing.provider,
        });
      }
    }
  } catch {
    // Ignore malformed partial file
  }
  return map;
}

async function main() {
  const retrievalOnly = process.argv.includes("--retrieval-only");
  const compareBaseline = process.argv.includes("--compare-baseline");
  const fastRag = process.argv.includes("--fast-rag");
  const resume = process.argv.includes("--resume");
  const splitFilter = parseSplitArg();
  const preferredProvider = parseProviderArg();
  const limit = parseIntArg("--limit");

  const devCases = loadSplitFile(DEV_GOLDEN_PATH, "dev");
  const heldOutCases = loadSplitFile(HELD_OUT_PATH, "held_out");
  const blindExternalCases = loadSplitFile(BLIND_EXTERNAL_PATH, "blind_external");

  const pool =
    splitFilter === "dev"
      ? devCases
      : splitFilter === "held_out"
        ? heldOutCases
        : splitFilter === "blind_external"
          ? blindExternalCases
          : [...devCases, ...heldOutCases, ...blindExternalCases];

  const testCases = limit ? pool.slice(0, limit) : pool;

  if (!retrievalOnly && !isAnyLlmConfigured()) {
    console.error(
      "Error: Either OPENROUTER_API_KEY or GEMINI_API_KEY is required for full LLM-as-a-Judge evaluation.",
    );
    console.error(
      "Tip: Run `npm run eval:retrieval` for offline retrieval benchmarking.",
    );
    process.exit(1);
  }

  const providerStatus = getProviderStatus(preferredProvider);
  const providerLabel = providerStatus.activeProvider ?? "offline";
  const delayMs =
    parseIntArg("--delay-ms") ?? (providerLabel === "openrouter" ? 2500 : 500);

  const resumedById = resume
    ? loadResumeItems(new Set(testCases.map((t) => t.id)))
    : new Map<string, EvalItemResult>();

  console.log(
    `Running evaluation (${retrievalOnly ? "retrieval-only" : compareBaseline ? "full + baseline" : "full"} | split=${splitFilter} | fastRag=${fastRag} | provider=${providerLabel}${resume ? ` | resumed=${resumedById.size}` : ""}) on ${testCases.length} test cases...`,
  );

  // Seed completedById with all valid resumed items so pre-existing results remain preserved at every checkpoint
  const completedById = new Map<string, EvalItemResult>();
  if (!retrievalOnly) {
    for (const [id, item] of resumedById.entries()) {
      if (!compareBaseline || item.baselineJudge) {
        completedById.set(id, item);
      }
    }
  }

  const orderedSnapshot = (): EvalItemResult[] =>
    testCases
      .map((tc) => completedById.get(tc.id))
      .filter((x): x is EvalItemResult => Boolean(x));

  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i];

    const resumed = completedById.get(tc.id);
    if (!retrievalOnly && resumed) {
      console.log(
        `  [${i + 1}/${testCases.length}] [${tc.split}:${tc.id}] (resumed) faith=${resumed.judge?.faithfulness} | ansRel=${resumed.judge?.answer_relevance} | persona=${resumed.judge?.persona_fidelity}`,
      );
      continue;
    }

    if (retrievalOnly) {
      const retrieval = await retrieveChunks(tc.question);
      const item: EvalItemResult = {
        id: tc.id,
        split: tc.split,
        category: tc.category,
        question: tc.question,
        isPost2015: tc.is_post_2015,
        evaluatedProvider: "offline",
        retrievalMode: retrieval.mode,
        topicRecallAt5: computeTopicRecall(tc.expected_topics, retrieval.items),
        docHitAt5: computeDocRecall(tc.expected_doc_ids, retrieval.items),
        retrievedDocIds: retrieval.items.map((r) => r.chunk.doc_id),
      };
      completedById.set(item.id, item);
      console.log(
        `  [${i + 1}/${testCases.length}] [${tc.split}:${tc.id}] topicRecall=${(item.topicRecallAt5 * 100).toFixed(0)}% | docHit=${item.docHitAt5 ?? "N/A"}`,
      );
      persistReport({
        status: i === testCases.length - 1 ? "completed" : "in_progress",
        retrievalOnly,
        compareBaseline,
        splitFilter,
        fastRag,
        provider: providerLabel,
        models: providerStatus.models,
        totalTarget: testCases.length,
        results: orderedSnapshot(),
      });
      continue;
    }

    const ragResult = await withRateLimitRetry(
      () =>
        askLKY({
          question: tc.question,
          provider: preferredProvider,
          enableCritic: !fastRag,
        }),
      `${tc.id}:rag`,
    );
    const citationCheck = extractAndValidateCitations(
      ragResult.answer,
      ragResult.retrievedChunks,
    );

    let judge: JudgeScores;
    let baselineJudge: JudgeScores | undefined;
    let baselineLatencyMs: number | undefined;

    if (compareBaseline) {
      const base = await withRateLimitRetry(
        () => askLKYBaseline(tc.question, preferredProvider),
        `${tc.id}:baseline`,
      );
      const pairwise = await withRateLimitRetry(
        () =>
          judgePairwiseComparison({
            testCase: tc,
            ragAnswer: ragResult.answer,
            baselineAnswer: base.answer,
            retrieved: ragResult.retrievedChunks,
            swapOrder: i % 2 === 1,
            provider: preferredProvider,
          }),
        `${tc.id}:judge`,
      );
      judge = pairwise.ragJudge;
      baselineJudge = pairwise.baselineJudge;
      baselineLatencyMs = base.latencyMs;
    } else {
      judge = await withRateLimitRetry(
        () =>
          judgeResponse({
            testCase: tc,
            answer: ragResult.answer,
            retrieved: ragResult.retrievedChunks,
            provider: preferredProvider,
          }),
        `${tc.id}:judge`,
      );
    }

    const item: EvalItemResult = {
      id: tc.id,
      split: tc.split,
      category: tc.category,
      question: tc.question,
      isPost2015: tc.is_post_2015,
      evaluatedProvider: providerLabel,
      retrievalMode: ragResult.telemetry.retrievalMode,
      topicRecallAt5: computeTopicRecall(
        tc.expected_topics,
        ragResult.retrievedChunks,
      ),
      docHitAt5: computeDocRecall(tc.expected_doc_ids, ragResult.retrievedChunks),
      retrievedDocIds: ragResult.retrievedChunks.map((r) => r.chunk.doc_id),
      citationValidityRate: citationCheck.validityRate,
      aiIsmCount: countAiIsms(ragResult.answer),
      latencyMs: ragResult.telemetry.latencyMs,
      judge,
      answerPreview: ragResult.answer.slice(0, 260),
      ...(baselineJudge ? { baselineJudge, baselineLatencyMs } : {}),
    };

    completedById.set(item.id, item);
    console.log(
      `  [${i + 1}/${testCases.length}] [${tc.split}:${tc.id}] faith=${judge.faithfulness} | ansRel=${judge.answer_relevance} | persona=${judge.persona_fidelity} | citeVal=${(citationCheck.validityRate * 100).toFixed(0)}%`,
    );

    const snapshot = orderedSnapshot();
    persistReport({
      status: snapshot.length === testCases.length ? "completed" : "in_progress",
      retrievalOnly,
      compareBaseline,
      splitFilter,
      fastRag,
      provider: providerLabel,
      models: providerStatus.models,
      totalTarget: testCases.length,
      results: snapshot,
    });

    if (i < testCases.length - 1 && delayMs > 0) {
      await sleep(delayMs);
    }
  }

  const finalSnapshot = orderedSnapshot();
  const finalReport = persistReport({
    status: finalSnapshot.length === testCases.length ? "completed" : "in_progress",
    retrievalOnly,
    compareBaseline,
    splitFilter,
    fastRag,
    provider: providerLabel,
    models: providerStatus.models,
    totalTarget: testCases.length,
    results: finalSnapshot,
  });

  console.log(`\nSaved evaluation report to ${REPORT_JSON_PATH}`);
  console.log(`Saved markdown summary to ${SUMMARY_MD_PATH}`);
  if (finalReport.byTrack.ground_truth) {
    console.log(
      "Track 1 (Ground-Truth):",
      finalReport.byTrack.ground_truth.aggregate,
    );
  }
  if (finalReport.byTrack.blind_external) {
    console.log(
      "Track 2 (Blind External):",
      finalReport.byTrack.blind_external.aggregate,
    );
  }
}

main().catch((err) => {
  console.error("Evaluation failed:", err);
  process.exit(1);
});
