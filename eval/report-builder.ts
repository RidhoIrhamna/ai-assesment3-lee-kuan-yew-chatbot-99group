import type { JudgeScores } from "./metrics";

export type EvalSplit = "dev" | "held_out" | "blind_external";
export type EvalTrackId = "ground_truth" | "blind_external";

export interface EvalItemResult {
  id: string;
  split: EvalSplit;
  category: string;
  question: string;
  isPost2015: boolean;
  evaluatedProvider?: string;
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

export interface BaselineMetrics {
  contextRelevance: number;
  faithfulness: number;
  answerRelevance: number;
  personaFidelity: number;
  latencyMs: number;
}

export interface TrackReport {
  track: EvalTrackId;
  label: string;
  methodology: string;
  splits: EvalSplit[];
  hasGoldRetrieval: boolean;
  totalCases: number;
  providers: string[];
  aggregate: Record<string, number | null>;
  baselineAggregate?: BaselineMetrics;
  bySplit: Record<string, Record<string, number | null>>;
  byCategory: Record<string, Record<string, number | null>>;
}

export interface ModelConfigSnapshot {
  fast: string;
  reasoning: string;
  critic: string;
  fallback: string;
  embedding: string;
}

export interface EvalReportData {
  generatedAt: string;
  status: "in_progress" | "completed";
  mode: "retrieval_only" | "full_with_baseline" | "full_rag_eval";
  splitFilter: string;
  fastRag: boolean;
  provider: string;
  models: ModelConfigSnapshot;
  totalCases: number;
  completedCases: number;
  aggregate: Record<string, number | null>;
  baselineAggregate?: BaselineMetrics;
  byTrack: Partial<Record<EvalTrackId, TrackReport>>;
  bySplit: Record<string, Record<string, number | null>>;
  byCategory: Record<string, Record<string, number | null>>;
  items: EvalItemResult[];
}

export function avg(nums: number[]): number {
  if (nums.length === 0) return 0;
  return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(3));
}

export function avgNullable(nums: Array<number | null>): number | null {
  const valid = nums.filter((n): n is number => n !== null);
  if (valid.length === 0) return null;
  return avg(valid);
}

function formatPctOrNa(
  val: number | null | undefined,
  decimals = 1,
  naLabel = "N/A (blind)",
): string {
  if (val === null || val === undefined) return naLabel;
  return `${(val * 100).toFixed(decimals)}%`;
}

function formatDelta(
  rag: number | null | undefined,
  base: number | undefined,
): string {
  if (rag === null || rag === undefined || base === undefined) return "—";
  const diff = rag - base;
  const sign = diff > 0 ? "+" : "";
  return `${sign}${diff.toFixed(2)}`;
}

export function computeGroupMetrics(
  group: EvalItemResult[],
  retrievalOnly: boolean,
  options?: { maskTaxonomyRecall?: boolean; includeCount?: boolean },
): Record<string, number | null> {
  const maskTaxonomyRecall = options?.maskTaxonomyRecall ?? false;
  const includeCount = options?.includeCount ?? true;

  return {
    ...(includeCount ? { count: group.length } : {}),
    topicRecallAt5: maskTaxonomyRecall
      ? null
      : avg(group.map((g) => g.topicRecallAt5)),
    docHitAt5: maskTaxonomyRecall
      ? null
      : avgNullable(group.map((g) => g.docHitAt5)),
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
          aiIsmCount: avg(group.map((g) => g.aiIsmCount ?? 0)),
          latencyMs: avg(group.map((g) => g.latencyMs ?? 0)),
        }),
  };
}

export function computeBaselineAggregate(
  group: EvalItemResult[],
  retrievalOnly: boolean,
  compareBaseline: boolean,
): BaselineMetrics | undefined {
  if (retrievalOnly || !compareBaseline) return undefined;
  const judged = group.filter((r) => r.baselineJudge);
  if (judged.length === 0) return undefined;

  return {
    contextRelevance: avg(
      judged.map((r) => r.baselineJudge?.context_relevance ?? 0),
    ),
    faithfulness: avg(judged.map((r) => r.baselineJudge?.faithfulness ?? 0)),
    answerRelevance: avg(
      judged.map((r) => r.baselineJudge?.answer_relevance ?? 0),
    ),
    personaFidelity: avg(
      judged.map((r) => r.baselineJudge?.persona_fidelity ?? 0),
    ),
    latencyMs: avg(judged.map((r) => r.baselineLatencyMs ?? 0)),
  };
}

function collectProviders(
  items: EvalItemResult[],
  fallbackProvider: string,
): string[] {
  const unique = Array.from(
    new Set(
      items
        .map((r) => r.evaluatedProvider?.trim())
        .filter((p): p is string => Boolean(p)),
    ),
  );
  return unique.length > 0 ? unique : [fallbackProvider];
}

function buildTrackCategoryMap(
  items: EvalItemResult[],
  retrievalOnly: boolean,
  maskTaxonomyRecall: boolean,
): Record<string, Record<string, number | null>> {
  const map: Record<string, Record<string, number | null>> = {};
  const categories = Array.from(new Set(items.map((r) => r.category)));
  for (const cat of categories) {
    const group = items.filter((r) => r.category === cat);
    map[cat] = computeGroupMetrics(group, retrievalOnly, {
      maskTaxonomyRecall,
      includeCount: true,
    });
  }
  return map;
}

export function buildEvalReport(params: {
  status: "in_progress" | "completed";
  retrievalOnly: boolean;
  compareBaseline: boolean;
  splitFilter: string;
  fastRag: boolean;
  provider: string;
  models: ModelConfigSnapshot;
  totalTarget: number;
  results: EvalItemResult[];
  generatedAt?: string;
}): EvalReportData {
  const { results, retrievalOnly, compareBaseline } = params;

  const gtItems = results.filter(
    (r) => r.split === "dev" || r.split === "held_out",
  );
  const blindItems = results.filter((r) => r.split === "blind_external");

  const byTrack: Partial<Record<EvalTrackId, TrackReport>> = {};

  if (gtItems.length > 0) {
    const gtBySplit: Record<string, Record<string, number | null>> = {};
    for (const splitName of ["dev", "held_out"] as const) {
      const group = gtItems.filter((r) => r.split === splitName);
      if (group.length > 0) {
        gtBySplit[splitName] = computeGroupMetrics(group, retrievalOnly, {
          maskTaxonomyRecall: false,
          includeCount: true,
        });
      }
    }

    const gtBaseline = computeBaselineAggregate(
      gtItems,
      retrievalOnly,
      compareBaseline,
    );

    byTrack.ground_truth = {
      track: "ground_truth",
      label: "Ground-Truth Benchmark (Dev + Held-Out)",
      methodology:
        "Corpus-aligned inquiries with verified gold document IDs and internal topic taxonomy. Measures deterministic Retrieval Recall (Topic Recall@5, Gold Doc Hit@5) alongside Blind A/B Pairwise LLM-as-a-Judge quality vs. No-RAG baseline.",
      splits: ["dev", "held_out"],
      hasGoldRetrieval: true,
      totalCases: gtItems.length,
      providers: collectProviders(gtItems, params.provider),
      aggregate: computeGroupMetrics(gtItems, retrievalOnly, {
        maskTaxonomyRecall: false,
        includeCount: false,
      }),
      ...(gtBaseline ? { baselineAggregate: gtBaseline } : {}),
      bySplit: gtBySplit,
      byCategory: buildTrackCategoryMap(gtItems, retrievalOnly, false),
    };
  }

  if (blindItems.length > 0) {
    const blindBaseline = computeBaselineAggregate(
      blindItems,
      retrievalOnly,
      compareBaseline,
    );

    byTrack.blind_external = {
      track: "blind_external",
      label: "Blind External Red-Team Benchmark",
      methodology:
        "Open-world adversarial and scenario prompts authored independently by an external AI with zero corpus visibility and no pre-assigned document IDs or corpus taxonomy tags. Retrieval quality is evaluated via semantic Context Relevance (1–5) rather than internal taxonomy matching; generation is scored via Blind A/B Pairwise Judge vs. No-RAG baseline.",
      splits: ["blind_external"],
      hasGoldRetrieval: false,
      totalCases: blindItems.length,
      providers: collectProviders(blindItems, params.provider),
      aggregate: computeGroupMetrics(blindItems, retrievalOnly, {
        maskTaxonomyRecall: true,
        includeCount: false,
      }),
      ...(blindBaseline ? { baselineAggregate: blindBaseline } : {}),
      bySplit: {
        blind_external: computeGroupMetrics(blindItems, retrievalOnly, {
          maskTaxonomyRecall: true,
          includeCount: true,
        }),
      },
      byCategory: buildTrackCategoryMap(blindItems, retrievalOnly, true),
    };
  }

  // Top-level backwards-compatible aggregate: retrieval recall strictly over GT items
  const allMetrics = computeGroupMetrics(results, retrievalOnly, {
    maskTaxonomyRecall: gtItems.length === 0,
    includeCount: false,
  });
  const aggregate: Record<string, number | null> = {
    ...allMetrics,
    topicRecallAt5:
      gtItems.length > 0 ? avg(gtItems.map((r) => r.topicRecallAt5)) : null,
    docHitAt5:
      gtItems.length > 0
        ? avgNullable(gtItems.map((r) => r.docHitAt5))
        : null,
  };

  const baselineAggregate = computeBaselineAggregate(
    results,
    retrievalOnly,
    compareBaseline,
  );

  const bySplit: Record<string, Record<string, number | null>> = {};
  for (const splitName of ["dev", "held_out", "blind_external"] as const) {
    const group = results.filter((r) => r.split === splitName);
    if (group.length > 0) {
      bySplit[splitName] = computeGroupMetrics(group, retrievalOnly, {
        maskTaxonomyRecall: splitName === "blind_external",
        includeCount: true,
      });
    }
  }

  const byCategory: Record<string, Record<string, number | null>> = {};
  const categories = Array.from(new Set(results.map((r) => r.category)));
  for (const cat of categories) {
    const group = results.filter((r) => r.category === cat);
    const gtInCat = group.filter(
      (r) => r.split === "dev" || r.split === "held_out",
    );
    const baseCatMetrics = computeGroupMetrics(group, retrievalOnly, {
      maskTaxonomyRecall: gtInCat.length === 0,
      includeCount: true,
    });
    byCategory[cat] = {
      ...baseCatMetrics,
      topicRecallAt5:
        gtInCat.length > 0
          ? avg(gtInCat.map((r) => r.topicRecallAt5))
          : null,
      docHitAt5:
        gtInCat.length > 0
          ? avgNullable(gtInCat.map((r) => r.docHitAt5))
          : null,
    };
  }

  return {
    generatedAt: params.generatedAt ?? new Date().toISOString(),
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
    byTrack,
    bySplit,
    byCategory,
    items: results,
  };
}

export function buildMarkdownSummary(report: EvalReportData): string {
  const isRetrievalOnly = report.mode === "retrieval_only";
  const gtTrack = report.byTrack.ground_truth;
  const blindTrack = report.byTrack.blind_external;

  const lines: string[] = [
    "# Evaluation Benchmark Summary",
    "",
    `- **Status:** \`${report.status}\` (${report.completedCases}/${report.totalCases} cases)`,
    `- **Generated:** ${report.generatedAt}`,
    `- **Mode:** \`${report.mode}\` (split=\`${report.splitFilter}\`, fastRag=\`${report.fastRag}\`)`,
    `- **Primary CLI Provider:** \`${report.provider}\``,
    `- **Models:** Fast \`${report.models.fast}\` | Reasoning \`${report.models.reasoning}\` | Critic \`${report.models.critic}\` | Fallback \`${report.models.fallback}\` | Embedding \`${report.models.embedding}\``,
    "",
    "> **Two-Track Evaluation Protocol:** Ground-Truth (`dev` + `held_out`) and Blind External Red-Team (`blind_external`) benchmarks are reported separately below. Ground-Truth measures deterministic retrieval (`Topic Recall@5`, `Gold Doc Hit@5`) against aligned corpus documents alongside Judge quality; Blind External tests zero-visibility open-world prompts where `expected_doc_ids` are absent and retrieval is graded via semantic `Context Relevance (1-5)` rather than internal taxonomy matching.",
  ];

  if (gtTrack) {
    const m = gtTrack.aggregate;
    const b = gtTrack.baselineAggregate;

    lines.push(
      "",
      `## Track 1: Ground-Truth Benchmark (Dev + Held-Out · ${gtTrack.totalCases} cases)`,
      "",
      `- **Methodology:** ${gtTrack.methodology}`,
      `- **Evaluated Provider(s):** ${gtTrack.providers.map((p) => `\`${p}\``).join(", ")}`,
      "",
      "| Metric | Hybrid RAG | Baseline (No RAG) | Delta |",
      "|---|---:|---:|---:|",
      `| Topic Recall@5 (Deterministic) | ${formatPctOrNa(m.topicRecallAt5, 1, "N/A")} | N/A | — |`,
      `| Gold Document Hit@5 (Deterministic) | ${formatPctOrNa(m.docHitAt5, 1, "N/A")} | N/A | — |`,
    );

    if (!isRetrievalOnly) {
      lines.push(
        `| Citation Validity Rate | ${formatPctOrNa(m.citationValidityRate, 1, "N/A")} | N/A | — |`,
        `| Context Relevance (1-5) | ${(m.contextRelevance ?? 0).toFixed(2)} | ${b ? b.contextRelevance.toFixed(2) : "—"} | ${formatDelta(m.contextRelevance, b?.contextRelevance)} |`,
        `| Faithfulness (1-5) | ${(m.faithfulness ?? 0).toFixed(2)} | ${b ? b.faithfulness.toFixed(2) : "—"} | ${formatDelta(m.faithfulness, b?.faithfulness)} |`,
        `| Answer Relevance (1-5) | ${(m.answerRelevance ?? 0).toFixed(2)} | ${b ? b.answerRelevance.toFixed(2) : "—"} | ${formatDelta(m.answerRelevance, b?.answerRelevance)} |`,
        `| LKY Persona Fidelity (1-5) | ${(m.personaFidelity ?? 0).toFixed(2)} | ${b ? b.personaFidelity.toFixed(2) : "—"} | ${formatDelta(m.personaFidelity, b?.personaFidelity)} |`,
        `| Avg AI-ism Count (lower is better) | ${(m.aiIsmCount ?? 0).toFixed(2)} | — | — |`,
        `| Avg Latency (ms) | ${Math.round(m.latencyMs ?? 0)} ms | ${b ? `${Math.round(b.latencyMs)} ms` : "—"} | — |`,
      );
    }

    if (Object.keys(gtTrack.bySplit).length > 0) {
      lines.push(
        "",
        "### Ground-Truth Split Comparison (Dev vs. Held-Out Unseen)",
        "",
      );
      if (isRetrievalOnly) {
        lines.push("| Split | Cases | Topic Recall@5 | Gold Doc Hit@5 |");
        lines.push("|---|---:|---:|---:|");
        for (const [splitName, sm] of Object.entries(gtTrack.bySplit)) {
          lines.push(
            `| ${splitName} | ${sm.count ?? 0} | ${formatPctOrNa(sm.topicRecallAt5, 1, "N/A")} | ${formatPctOrNa(sm.docHitAt5, 1, "N/A")} |`,
          );
        }
      } else {
        lines.push(
          "| Split | Cases | Topic Recall@5 | Gold Doc Hit@5 | Faithfulness | Answer Rel. | Persona Fidelity |",
        );
        lines.push("|---|---:|---:|---:|---:|---:|---:|");
        for (const [splitName, sm] of Object.entries(gtTrack.bySplit)) {
          lines.push(
            `| ${splitName} | ${sm.count ?? 0} | ${formatPctOrNa(sm.topicRecallAt5, 1, "N/A")} | ${formatPctOrNa(sm.docHitAt5, 1, "N/A")} | ${(sm.faithfulness ?? 0).toFixed(2)} | ${(sm.answerRelevance ?? 0).toFixed(2)} | ${(sm.personaFidelity ?? 0).toFixed(2)} |`,
          );
        }
      }
    }

    if (Object.keys(gtTrack.byCategory).length > 0) {
      lines.push("", "### Ground-Truth Breakdown by Category", "");
      if (isRetrievalOnly) {
        lines.push("| Category | Cases | Topic Recall@5 | Gold Doc Hit@5 |");
        lines.push("|---|---:|---:|---:|");
        for (const [cat, cm] of Object.entries(gtTrack.byCategory)) {
          lines.push(
            `| ${cat} | ${cm.count ?? 0} | ${formatPctOrNa(cm.topicRecallAt5, 1, "N/A")} | ${formatPctOrNa(cm.docHitAt5, 1, "N/A")} |`,
          );
        }
      } else {
        lines.push(
          "| Category | Cases | Topic Recall@5 | Gold Doc Hit@5 | Faithfulness | Answer Rel. | Persona Fidelity |",
        );
        lines.push("|---|---:|---:|---:|---:|---:|---:|");
        for (const [cat, cm] of Object.entries(gtTrack.byCategory)) {
          lines.push(
            `| ${cat} | ${cm.count ?? 0} | ${formatPctOrNa(cm.topicRecallAt5, 1, "N/A")} | ${formatPctOrNa(cm.docHitAt5, 1, "N/A")} | ${(cm.faithfulness ?? 0).toFixed(2)} | ${(cm.answerRelevance ?? 0).toFixed(2)} | ${(cm.personaFidelity ?? 0).toFixed(2)} |`,
          );
        }
      }
    }
  }

  if (blindTrack) {
    const m = blindTrack.aggregate;
    const b = blindTrack.baselineAggregate;

    lines.push(
      "",
      `## Track 2: Blind External Red-Team Benchmark (${blindTrack.totalCases} cases)`,
      "",
      `- **Methodology:** ${blindTrack.methodology}`,
      `- **Retrieval Note:** \`Gold Doc Hit@5\` is \`N/A (blind)\` (\`expected_doc_ids: []\`) and internal taxonomy \`Topic Recall@5\` is excluded; retrieval quality is graded semantically via \`Context Relevance (1-5)\`.`,
      `- **Evaluated Provider(s):** ${blindTrack.providers.map((p) => `\`${p}\``).join(", ")}`,
      "",
    );

    if (isRetrievalOnly) {
      lines.push(
        "_Blind external cases carry no pre-assigned `expected_doc_ids`; run with an LLM provider (`npm run eval:blind`) to evaluate semantic Context Relevance and faithfulness._",
      );
    } else {
      lines.push(
        "| Metric | Hybrid RAG | Baseline (No RAG) | Delta |",
        "|---|---:|---:|---:|",
        `| Context Relevance (1-5) | ${(m.contextRelevance ?? 0).toFixed(2)} | ${b ? b.contextRelevance.toFixed(2) : "—"} | ${formatDelta(m.contextRelevance, b?.contextRelevance)} |`,
        `| Faithfulness (1-5) | ${(m.faithfulness ?? 0).toFixed(2)} | ${b ? b.faithfulness.toFixed(2) : "—"} | ${formatDelta(m.faithfulness, b?.faithfulness)} |`,
        `| Answer Relevance (1-5) | ${(m.answerRelevance ?? 0).toFixed(2)} | ${b ? b.answerRelevance.toFixed(2) : "—"} | ${formatDelta(m.answerRelevance, b?.answerRelevance)} |`,
        `| LKY Persona Fidelity (1-5) | ${(m.personaFidelity ?? 0).toFixed(2)} | ${b ? b.personaFidelity.toFixed(2) : "—"} | ${formatDelta(m.personaFidelity, b?.personaFidelity)} |`,
        `| Citation Validity Rate | ${formatPctOrNa(m.citationValidityRate, 1, "N/A")} | N/A | — |`,
        `| Avg AI-ism Count (lower is better) | ${(m.aiIsmCount ?? 0).toFixed(2)} | — | — |`,
        `| Avg Latency (ms) | ${Math.round(m.latencyMs ?? 0)} ms | ${b ? `${Math.round(b.latencyMs)} ms` : "—"} | — |`,
      );

      if (Object.keys(blindTrack.byCategory).length > 0) {
        lines.push("", "### Blind External Breakdown by Category", "");
        lines.push(
          "| Category | Cases | Context Rel. | Citation Val. | Faithfulness | Answer Rel. | Persona Fidelity |",
        );
        lines.push("|---|---:|---:|---:|---:|---:|---:|");
        for (const [cat, cm] of Object.entries(blindTrack.byCategory)) {
          lines.push(
            `| ${cat} | ${cm.count ?? 0} | ${(cm.contextRelevance ?? 0).toFixed(2)} | ${formatPctOrNa(cm.citationValidityRate, 1, "N/A")} | ${(cm.faithfulness ?? 0).toFixed(2)} | ${(cm.answerRelevance ?? 0).toFixed(2)} | ${(cm.personaFidelity ?? 0).toFixed(2)} |`,
          );
        }
      }
    }
  }

  const gtItems = report.items.filter(
    (item) => item.split === "dev" || item.split === "held_out",
  );
  const blindItems = report.items.filter(
    (item) => item.split === "blind_external",
  );

  lines.push("", "## Per-Case Diagnostics");

  if (gtItems.length > 0) {
    lines.push("", "### Track 1: Ground-Truth Per-Case Diagnostics", "");
    if (isRetrievalOnly) {
      lines.push(
        "| ID | Split | Category | Mode | Topic Recall@5 | Doc Hit@5 | Top Sources |",
      );
      lines.push("|---|---|---|---|---:|---:|---|");
      for (const item of gtItems) {
        lines.push(
          `| ${item.id} | ${item.split} | ${item.category} | ${item.retrievalMode} | ${formatPctOrNa(item.topicRecallAt5, 0, "N/A")} | ${formatPctOrNa(item.docHitAt5, 0, "N/A")} | ${item.retrievedDocIds.slice(0, 3).join(", ")} |`,
        );
      }
    } else {
      lines.push(
        "| ID | Split | Category | Mode | Topic Recall@5 | Doc Hit@5 | Faith. | Ans. Rel. | Persona | Cite Val. | Top Sources |",
      );
      lines.push("|---|---|---|---|---:|---:|---:|---:|---:|---:|---|");
      for (const item of gtItems) {
        lines.push(
          `| ${item.id} | ${item.split} | ${item.category} | ${item.retrievalMode} | ${formatPctOrNa(item.topicRecallAt5, 0, "N/A")} | ${formatPctOrNa(item.docHitAt5, 0, "N/A")} | ${item.judge?.faithfulness ?? "—"} | ${item.judge?.answer_relevance ?? "—"} | ${item.judge?.persona_fidelity ?? "—"} | ${formatPctOrNa(item.citationValidityRate ?? 1, 0, "N/A")} | ${item.retrievedDocIds.slice(0, 3).join(", ")} |`,
        );
      }
    }
  }

  if (blindItems.length > 0) {
    lines.push("", "### Track 2: Blind External Per-Case Diagnostics", "");
    if (isRetrievalOnly) {
      lines.push("| ID | Category | Mode | Top Sources |");
      lines.push("|---|---|---|---|");
      for (const item of blindItems) {
        lines.push(
          `| ${item.id} | ${item.category} | ${item.retrievalMode} | ${item.retrievedDocIds.slice(0, 3).join(", ")} |`,
        );
      }
    } else {
      lines.push(
        "| ID | Category | Mode | Context Rel. | Faith. | Ans. Rel. | Persona | Cite Val. | AI-isms | Top Sources |",
      );
      lines.push("|---|---|---|---:|---:|---:|---:|---:|---:|---|");
      for (const item of blindItems) {
        lines.push(
          `| ${item.id} | ${item.category} | ${item.retrievalMode} | ${item.judge?.context_relevance ?? "—"} | ${item.judge?.faithfulness ?? "—"} | ${item.judge?.answer_relevance ?? "—"} | ${item.judge?.persona_fidelity ?? "—"} | ${formatPctOrNa(item.citationValidityRate ?? 1, 0, "N/A")} | ${item.aiIsmCount ?? 0} | ${item.retrievedDocIds.slice(0, 3).join(", ")} |`,
        );
      }
    }
  }

  return lines.join("\n") + "\n";
}
