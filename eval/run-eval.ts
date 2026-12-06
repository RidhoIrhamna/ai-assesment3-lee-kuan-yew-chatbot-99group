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

type EvalSplit = "dev" | "held_out" | "blind_external";

interface SplitTestCase extends GoldenTestCase {
  split: EvalSplit;
}

interface EvalItemResult {
  id: string;
  split: EvalSplit;
  category: string;
  question: string;
  isPost2015: boolean;
  retrievalMode: "hybrid" | "bm25";
  topicRecallAt5: number;
  docHitAt5: number | null;
  retrievedDocIds: string[];
  citationValidityRate?: number;
  aiIsmCount?: number;
  latencyMs?: number;
  judge?: JudgeScores;
  answerPreview?: string;
  baselineJudge?: JudgeScores;
  baselineLatencyMs?: number;
}

function avg(nums: number[]): number {
  if (nums.length === 0) return 0;
  return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(3));
}

function avgNullable(nums: Array<number | null>): number | null {
  const valid = nums.filter((n): n is number => n !== null);
  if (valid.length === 0) return null;
  return avg(valid);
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

function formatPctOrNa(val: number | null | undefined, decimals = 1): string {
  if (val === null || val === undefined) return "N/A (blind)";
  return `${(val * 100).toFixed(decimals)}%`;
}

function computeGroupMetrics(
  group: EvalItemResult[],
  retrievalOnly: boolean,
): Record<string, number | null> {
  return {
    count: group.length,
    topicRecallAt5: avg(group.map((g) => g.topicRecallAt5)),
    docHitAt5: avgNullable(group.map((g) => g.docHitAt5)),
    ...(retrievalOnly
      ? {}
      : {
          citationValidityRate: avg(
            group.map((g) => g.citationValidityRate ?? 1),
          ),
          contextRelevance: avg(
            group.map((g) => g.judge?.context_relevance ?? 0),
          ),
          faithfulness: avg(group.map((g) => g.judge?.faithfulness ?? 0)),
          answerRelevance: avg(
            group.map((g) => g.judge?.answer_relevance ?? 0),
          ),
          personaFidelity: avg(
            group.map((g) => g.judge?.persona_fidelity ?? 0),
          ),
        }),
  };
}

function buildMarkdownSummary(report: {
  generatedAt: string;
  status: "in_progress" | "completed";
  mode: string;
  splitFilter: string;
  fastRag: boolean;
  provider: string;
  models: {
    fast: string;
    reasoning: string;
    critic: string;
    fallback: string;
    embedding: string;
  };
  totalCases: number;
  completedCases: number;
  aggregate: Record<string, number | null>;
  baselineAggregate?: Record<string, number>;
  bySplit: Record<string, Record<string, number | null>>;
  byCategory: Record<string, Record<string, number | null>>;
  items: EvalItemResult[];
}): string {
  const lines: string[] = [
    "# Evaluation Benchmark Summary",
    "",
    `- **Status:** \`${report.status}\` (${report.completedCases}/${report.totalCases} cases)`,
    `- **Generated:** ${report.generatedAt}`,
    `- **Mode:** \`${report.mode}\` (split=\`${report.splitFilter}\`, fastRag=\`${report.fastRag}\`)`,
    `- **Provider:** \`${report.provider}\``,
    `- **Models:** Fast \`${report.models.fast}\` | Reasoning \`${report.models.reasoning}\` | Critic \`${report.models.critic}\` | Fallback \`${report.models.fallback}\` | Embedding \`${report.models.embedding}\``,
    "",
    "## Aggregate Metrics",
    "",
    "| Metric | Hybrid RAG | Baseline (No RAG) |",
    "|---|---:|---:|",
  ];

  const b = report.baselineAggregate;
  lines.push(
    `| Topic Recall@5 | ${formatPctOrNa(report.aggregate.topicRecallAt5)} | N/A |`,
  );
  lines.push(
    `| Gold Document Hit@5 | ${formatPctOrNa(report.aggregate.docHitAt5)} | N/A |`,
  );

  if (report.mode !== "retrieval_only") {
    lines.push(
      `| Citation Validity Rate | ${formatPctOrNa(report.aggregate.citationValidityRate)} | N/A |`,
    );
    lines.push(
      `| Context Relevance (1-5) | ${(report.aggregate.contextRelevance ?? 0).toFixed(2)} | ${b ? b.contextRelevance.toFixed(2) : "—"} |`,
    );
    lines.push(
      `| Faithfulness (1-5) | ${(report.aggregate.faithfulness ?? 0).toFixed(2)} | ${b ? b.faithfulness.toFixed(2) : "—"} |`,
    );
    lines.push(
      `| Answer Relevance (1-5) | ${(report.aggregate.answerRelevance ?? 0).toFixed(2)} | ${b ? b.answerRelevance.toFixed(2) : "—"} |`,
    );
    lines.push(
      `| LKY Persona Fidelity (1-5) | ${(report.aggregate.personaFidelity ?? 0).toFixed(2)} | ${b ? b.personaFidelity.toFixed(2) : "—"} |`,
    );
    lines.push(
      `| Avg AI-ism Count (lower is better) | ${(report.aggregate.aiIsmCount ?? 0).toFixed(2)} | — |`,
    );
    lines.push(
      `| Avg Latency (ms) | ${Math.round(report.aggregate.latencyMs ?? 0)} ms | ${b ? `${Math.round(b.latencyMs)} ms` : "—"} |`,
    );
  }

  if (Object.keys(report.bySplit).length > 0) {
    lines.push("", "## Split Comparison: Dev vs. Held-Out vs. Blind External", "");
    if (report.mode === "retrieval_only") {
      lines.push("| Split | Cases | Topic Recall@5 | Gold Doc Hit@5 |");
      lines.push("|---|---:|---:|---:|");
      for (const [splitName, m] of Object.entries(report.bySplit)) {
        lines.push(
          `| ${splitName} | ${m.count ?? 0} | ${formatPctOrNa(m.topicRecallAt5)} | ${formatPctOrNa(m.docHitAt5)} |`,
        );
      }
    } else {
      lines.push(
        "| Split | Cases | Topic Recall@5 | Doc Hit@5 | Faithfulness | Answer Rel. | Persona Fidelity |",
      );
      lines.push("|---|---:|---:|---:|---:|---:|---:|");
      for (const [splitName, m] of Object.entries(report.bySplit)) {
        lines.push(
          `| ${splitName} | ${m.count ?? 0} | ${formatPctOrNa(m.topicRecallAt5)} | ${formatPctOrNa(m.docHitAt5)} | ${(m.faithfulness ?? 0).toFixed(2)} | ${(m.answerRelevance ?? 0).toFixed(2)} | ${(m.personaFidelity ?? 0).toFixed(2)} |`,
        );
      }
    }
  }

  lines.push("", "## Breakdown by Category", "");
  if (report.mode === "retrieval_only") {
    lines.push("| Category | Cases | Topic Recall@5 | Gold Doc Hit@5 |");
    lines.push("|---|---:|---:|---:|");
    for (const [cat, m] of Object.entries(report.byCategory)) {
      lines.push(
        `| ${cat} | ${m.count ?? 0} | ${formatPctOrNa(m.topicRecallAt5)} | ${formatPctOrNa(m.docHitAt5)} |`,
      );
    }
  } else {
    lines.push(
      "| Category | Cases | Topic Recall@5 | Faithfulness | Answer Rel. | Persona Fidelity |",
    );
    lines.push("|---|---:|---:|---:|---:|---:|");
    for (const [cat, m] of Object.entries(report.byCategory)) {
      lines.push(
        `| ${cat} | ${m.count ?? 0} | ${formatPctOrNa(m.topicRecallAt5)} | ${(m.faithfulness ?? 0).toFixed(2)} | ${(m.answerRelevance ?? 0).toFixed(2)} | ${(m.personaFidelity ?? 0).toFixed(2)} |`,
      );
    }
  }

  lines.push("", "## Per-Case Diagnostics", "");
  lines.push("| ID | Split | Category | Mode | Topic Recall@5 | Doc Hit@5 | Top Sources |");
  lines.push("|---|---|---|---|---:|---:|---|");
  for (const item of report.items) {
    lines.push(
      `| ${item.id} | ${item.split} | ${item.category} | ${item.retrievalMode} | ${formatPctOrNa(item.topicRecallAt5, 0)} | ${formatPctOrNa(item.docHitAt5, 0)} | ${item.retrievedDocIds.slice(0, 3).join(", ")} |`,
    );
  }

  return lines.join("\n") + "\n";
}

function persistReport(params: {
  status: "in_progress" | "completed";
  retrievalOnly: boolean;
  compareBaseline: boolean;
  splitFilter: string;
  fastRag: boolean;
  provider: string;
  models: {
    fast: string;
    reasoning: string;
    critic: string;
    fallback: string;
    embedding: string;
  };
  totalTarget: number;
  results: EvalItemResult[];
}) {
  const { results, retrievalOnly, compareBaseline } = params;
  const aggregate: Record<string, number | null> = {
    topicRecallAt5: avg(results.map((r) => r.topicRecallAt5)),
    docHitAt5: avgNullable(results.map((r) => r.docHitAt5)),
  };

  if (!retrievalOnly) {
    aggregate.citationValidityRate = avg(
      results.map((r) => r.citationValidityRate ?? 1),
    );
    aggregate.contextRelevance = avg(
      results.map((r) => r.judge?.context_relevance ?? 0),
    );
    aggregate.faithfulness = avg(results.map((r) => r.judge?.faithfulness ?? 0));
    aggregate.answerRelevance = avg(
      results.map((r) => r.judge?.answer_relevance ?? 0),
    );
    aggregate.personaFidelity = avg(
      results.map((r) => r.judge?.persona_fidelity ?? 0),
    );
    aggregate.aiIsmCount = avg(results.map((r) => r.aiIsmCount ?? 0));
    aggregate.latencyMs = avg(results.map((r) => r.latencyMs ?? 0));
  }

  const baselineAggregate =
    !retrievalOnly && compareBaseline && results.some((r) => r.baselineJudge)
      ? {
          contextRelevance: avg(
            results.map((r) => r.baselineJudge?.context_relevance ?? 0),
          ),
          faithfulness: avg(results.map((r) => r.baselineJudge?.faithfulness ?? 0)),
          answerRelevance: avg(
            results.map((r) => r.baselineJudge?.answer_relevance ?? 0),
          ),
          personaFidelity: avg(
            results.map((r) => r.baselineJudge?.persona_fidelity ?? 0),
          ),
          latencyMs: avg(results.map((r) => r.baselineLatencyMs ?? 0)),
        }
      : undefined;

  const bySplit: Record<string, Record<string, number | null>> = {};
  for (const splitName of ["dev", "held_out", "blind_external"] as const) {
    const group = results.filter((r) => r.split === splitName);
    if (group.length > 0) {
      bySplit[splitName] = computeGroupMetrics(group, retrievalOnly);
    }
  }

  const byCategory: Record<string, Record<string, number | null>> = {};
  const categories = Array.from(new Set(results.map((r) => r.category)));
  for (const cat of categories) {
    const group = results.filter((r) => r.category === cat);
    byCategory[cat] = computeGroupMetrics(group, retrievalOnly);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    status: params.status,
    mode: retrievalOnly
      ? "retrieval_only"
      : compareBaseline
        ? "full_with_baseline"
        : "full_rag_eval",
    splitFilter: params.splitFilter,
    fastRag: params.fastRag,
    provider: params.provider,
    models: params.models,
    totalCases: params.totalTarget,
    completedCases: results.length,
    aggregate,
    ...(baselineAggregate ? { baselineAggregate } : {}),
    bySplit,
    byCategory,
    items: results,
  };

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
  const backoffsMs = [15000, 30000];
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
      items?: EvalItemResult[];
    };
    for (const item of existing.items ?? []) {
      if (item?.id && targetIds.has(item.id) && item.judge) {
        map.set(item.id, item);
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

  const results: EvalItemResult[] = [];

  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i];

    const resumed = resumedById.get(tc.id);
    if (!retrievalOnly && resumed && (!compareBaseline || resumed.baselineJudge)) {
      results.push(resumed);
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
        retrievalMode: retrieval.mode,
        topicRecallAt5: computeTopicRecall(tc.expected_topics, retrieval.items),
        docHitAt5: computeDocRecall(tc.expected_doc_ids, retrieval.items),
        retrievedDocIds: retrieval.items.map((r) => r.chunk.doc_id),
      };
      results.push(item);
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
        results,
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

    results.push(item);
    console.log(
      `  [${i + 1}/${testCases.length}] [${tc.split}:${tc.id}] faith=${judge.faithfulness} | ansRel=${judge.answer_relevance} | persona=${judge.persona_fidelity} | citeVal=${(citationCheck.validityRate * 100).toFixed(0)}%`,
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
      results,
    });

    if (i < testCases.length - 1 && delayMs > 0) {
      await sleep(delayMs);
    }
  }

  const finalReport = persistReport({
    status: "completed",
    retrievalOnly,
    compareBaseline,
    splitFilter,
    fastRag,
    provider: providerLabel,
    models: providerStatus.models,
    totalTarget: testCases.length,
    results,
  });

  console.log(`\nSaved evaluation report to ${REPORT_JSON_PATH}`);
  console.log(`Saved markdown summary to ${SUMMARY_MD_PATH}`);
  console.log("Aggregate:", finalReport.aggregate);
  console.log("By Split:", finalReport.bySplit);
}

main().catch((err) => {
  console.error("Evaluation failed:", err);
  process.exit(1);
});
