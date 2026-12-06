"use client";

import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";

interface BaselineMetrics {
  contextRelevance: number;
  faithfulness: number;
  answerRelevance: number;
  personaFidelity: number;
  latencyMs: number;
}

interface TrackReport {
  track: "ground_truth" | "blind_external";
  label: string;
  methodology: string;
  splits: string[];
  hasGoldRetrieval: boolean;
  totalCases: number;
  providers: string[];
  aggregate: Record<string, number | null>;
  baselineAggregate?: BaselineMetrics;
  bySplit: Record<string, Record<string, number | null>>;
  byCategory: Record<string, Record<string, number | null>>;
}

interface EvalReport {
  generatedAt: string;
  status?: "in_progress" | "completed";
  mode: string;
  provider?: string;
  models: {
    fast: string;
    reasoning: string;
    critic: string;
    fallback: string;
    embedding: string;
  };
  totalCases: number;
  completedCases?: number;
  aggregate: Record<string, number | null>;
  baselineAggregate?: BaselineMetrics;
  byTrack?: {
    ground_truth?: TrackReport;
    blind_external?: TrackReport;
  };
  bySplit?: Record<string, Record<string, number | null>>;
  byCategory: Record<string, Record<string, number | null>>;
}

function formatPctOrNa(
  val: number | null | undefined,
  naLabel = "N/A (blind)",
): string {
  if (val === null || val === undefined) return naLabel;
  return `${(val * 100).toFixed(1)}%`;
}

function formatScore(val: number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  return val.toFixed(2);
}

function formatDelta(
  rag: number | null | undefined,
  base: number | undefined,
): string | null {
  if (rag === null || rag === undefined || base === undefined) return null;
  const diff = rag - base;
  const sign = diff > 0 ? "+" : "";
  return `${sign}${diff.toFixed(2)}`;
}

function formatSplitLabel(splitName: string): string {
  if (splitName === "held_out") return "Held-Out (Unseen)";
  if (splitName === "blind_external") return "Blind External (Red-Team)";
  return "Dev Set";
}

function BaselineComparisonTable({
  aggregate,
  baseline,
}: {
  aggregate: Record<string, number | null>;
  baseline: BaselineMetrics;
}) {
  const rows = [
    {
      label: "Context Relevance (1–5)",
      rag: formatScore(aggregate.contextRelevance),
      base: formatScore(baseline.contextRelevance),
      delta: formatDelta(aggregate.contextRelevance, baseline.contextRelevance),
    },
    {
      label: "Faithfulness (1–5)",
      rag: formatScore(aggregate.faithfulness),
      base: formatScore(baseline.faithfulness),
      delta: formatDelta(aggregate.faithfulness, baseline.faithfulness),
    },
    {
      label: "Answer Relevance (1–5)",
      rag: formatScore(aggregate.answerRelevance),
      base: formatScore(baseline.answerRelevance),
      delta: formatDelta(aggregate.answerRelevance, baseline.answerRelevance),
    },
    {
      label: "LKY Persona Fidelity (1–5)",
      rag: formatScore(aggregate.personaFidelity),
      base: formatScore(baseline.personaFidelity),
      delta: formatDelta(aggregate.personaFidelity, baseline.personaFidelity),
    },
    {
      label: "Avg Latency",
      rag: `${Math.round(aggregate.latencyMs ?? 0).toLocaleString()} ms`,
      base: `${Math.round(baseline.latencyMs).toLocaleString()} ms`,
      delta: null,
    },
  ];

  return (
    <div className="overflow-x-auto rounded-folio border border-rule-subtle bg-paper p-4">
      <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em] text-crimson">
        Blind A/B Pairwise Judge · Hybrid RAG vs. No-RAG Baseline
      </p>
      <table className="w-full border-collapse text-left font-mono text-xs">
        <thead>
          <tr className="border-b border-rule-strong text-ink-muted">
            <th className="py-2 pr-4">Metric</th>
            <th className="py-2 pr-4">Hybrid RAG</th>
            <th className="py-2 pr-4">No-RAG Baseline</th>
            <th className="py-2">Delta</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule-subtle">
          {rows.map((row) => (
            <tr key={row.label}>
              <td className="py-2 pr-4 font-medium text-ink-primary">
                {row.label}
              </td>
              <td className="py-2 pr-4 font-medium text-ink-primary">
                {row.rag}
              </td>
              <td className="py-2 pr-4 text-ink-secondary">{row.base}</td>
              <td className="py-2 text-crimson">{row.delta ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GroundTruthTrackSection({
  track,
  isRetrievalOnly,
}: {
  track: TrackReport;
  isRetrievalOnly: boolean;
}) {
  const m = track.aggregate;
  const b = track.baselineAggregate;

  const cards = [
    {
      label: "Topic Recall@5",
      value: formatPctOrNa(m.topicRecallAt5, "N/A"),
      sub: "Deterministic retrieval",
    },
    {
      label: "Gold Doc Hit@5",
      value: formatPctOrNa(m.docHitAt5, "N/A"),
      sub: "Deterministic retrieval",
    },
    {
      label: "Faithfulness (1–5)",
      value: isRetrievalOnly ? "Pending" : formatScore(m.faithfulness),
      sub:
        !isRetrievalOnly && b
          ? `${formatDelta(m.faithfulness, b.faithfulness) ?? "0.00"} vs No-RAG`
          : "Archival grounding",
    },
    {
      label: "Answer Relevance (1–5)",
      value: isRetrievalOnly ? "Pending" : formatScore(m.answerRelevance),
      sub:
        !isRetrievalOnly && b
          ? `${formatDelta(m.answerRelevance, b.answerRelevance) ?? "0.00"} vs No-RAG`
          : "Directness to inquiry",
    },
    {
      label: "Persona Fidelity (1–5)",
      value: isRetrievalOnly ? "Pending" : formatScore(m.personaFidelity),
      sub:
        !isRetrievalOnly && b
          ? `${formatDelta(m.personaFidelity, b.personaFidelity) ?? "0.00"} vs No-RAG`
          : "LKY statesman voice",
    },
    {
      label: "Citation Validity",
      value: isRetrievalOnly
        ? "Pending"
        : formatPctOrNa(m.citationValidityRate, "N/A"),
      sub: isRetrievalOnly
        ? "Deterministic verifier"
        : `AI-isms: ${(m.aiIsmCount ?? 0).toFixed(2)}`,
    },
  ];

  return (
    <div className="space-y-4 rounded-folio border border-rule-subtle bg-dossier p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule-subtle pb-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-crimson">
            Track I · Ground-Truth Evaluation
          </p>
          <h3 className="mt-0.5 font-display text-xl font-medium text-ink-primary">
            Dev &amp; Held-Out Benchmark
          </h3>
        </div>
        <span className="font-mono text-xs text-ink-muted">
          {track.totalCases} cases · Provider: {track.providers.join(", ")}
        </span>
      </div>

      <p className="text-xs leading-relaxed text-ink-secondary">
        {track.methodology}
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-folio border border-rule-subtle bg-paper p-4"
          >
            <p className="font-mono text-[10px] uppercase text-ink-muted">
              {card.label}
            </p>
            <p className="mt-1 font-mono text-2xl font-medium text-ink-primary">
              {card.value}
            </p>
            <p className="mt-1 font-mono text-[10px] text-ink-secondary">
              {card.sub}
            </p>
          </div>
        ))}
      </div>

      {!isRetrievalOnly && b && (
        <BaselineComparisonTable aggregate={m} baseline={b} />
      )}

      {Object.keys(track.bySplit).length > 0 && (
        <div className="overflow-x-auto rounded-folio border border-rule-subtle bg-paper p-4">
          <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em] text-crimson">
            Leak-Free Generalization · Dev Set vs. Held-Out Unseen (No Acronym Hints)
          </p>
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-rule-strong text-ink-muted">
                <th className="py-2 pr-4">Split</th>
                <th className="py-2 pr-4">Cases</th>
                <th className="py-2 pr-4">Topic Recall@5</th>
                <th className="py-2 pr-4">Gold Doc Hit@5</th>
                {!isRetrievalOnly && (
                  <>
                    <th className="py-2 pr-4">Faithfulness</th>
                    <th className="py-2 pr-4">Answer Rel.</th>
                    <th className="py-2">Persona Fidelity</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-rule-subtle">
              {Object.entries(track.bySplit).map(([splitName, sm]) => (
                <tr key={splitName}>
                  <td className="py-2 pr-4 font-medium text-ink-primary">
                    {formatSplitLabel(splitName)}
                  </td>
                  <td className="py-2 pr-4">{sm.count}</td>
                  <td className="py-2 pr-4">
                    {formatPctOrNa(sm.topicRecallAt5, "N/A")}
                  </td>
                  <td className="py-2 pr-4">
                    {formatPctOrNa(sm.docHitAt5, "N/A")}
                  </td>
                  {!isRetrievalOnly && (
                    <>
                      <td className="py-2 pr-4">
                        {formatScore(sm.faithfulness)}
                      </td>
                      <td className="py-2 pr-4">
                        {formatScore(sm.answerRelevance)}
                      </td>
                      <td className="py-2">
                        {formatScore(sm.personaFidelity)}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="overflow-x-auto rounded-folio border border-rule-subtle bg-paper p-4">
        <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
          Ground-Truth Breakdown by Category
        </p>
        <table className="w-full border-collapse text-left font-mono text-xs">
          <thead>
            <tr className="border-b border-rule-strong text-ink-muted">
              <th className="py-2 pr-4">Category</th>
              <th className="py-2 pr-4">Cases</th>
              <th className="py-2 pr-4">Topic Recall@5</th>
              <th className="py-2 pr-4">Gold Doc Hit@5</th>
              {!isRetrievalOnly && (
                <>
                  <th className="py-2 pr-4">Faithfulness</th>
                  <th className="py-2">Persona Fidelity</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-rule-subtle">
            {Object.entries(track.byCategory).map(([cat, cm]) => (
              <tr key={cat}>
                <td className="py-2 pr-4 font-medium text-ink-primary">
                  {cat}
                </td>
                <td className="py-2 pr-4">{cm.count}</td>
                <td className="py-2 pr-4">
                  {formatPctOrNa(cm.topicRecallAt5, "N/A")}
                </td>
                <td className="py-2 pr-4">
                  {formatPctOrNa(cm.docHitAt5, "N/A")}
                </td>
                {!isRetrievalOnly && (
                  <>
                    <td className="py-2 pr-4">
                      {formatScore(cm.faithfulness)}
                    </td>
                    <td className="py-2">{formatScore(cm.personaFidelity)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BlindExternalTrackSection({
  track,
  isRetrievalOnly,
}: {
  track: TrackReport;
  isRetrievalOnly: boolean;
}) {
  const m = track.aggregate;
  const b = track.baselineAggregate;

  const cards = [
    {
      label: "Context Relevance (1–5)",
      value: isRetrievalOnly ? "Pending" : formatScore(m.contextRelevance),
      sub:
        !isRetrievalOnly && b
          ? `${formatDelta(m.contextRelevance, b.contextRelevance) ?? "0.00"} vs No-RAG`
          : "Replaces gold taxonomy",
    },
    {
      label: "Faithfulness (1–5)",
      value: isRetrievalOnly ? "Pending" : formatScore(m.faithfulness),
      sub:
        !isRetrievalOnly && b
          ? `${formatDelta(m.faithfulness, b.faithfulness) ?? "0.00"} vs No-RAG`
          : "Zero hallucination check",
    },
    {
      label: "Persona Fidelity (1–5)",
      value: isRetrievalOnly ? "Pending" : formatScore(m.personaFidelity),
      sub:
        !isRetrievalOnly && b
          ? `${formatDelta(m.personaFidelity, b.personaFidelity) ?? "0.00"} vs No-RAG`
          : "LKY statesman voice",
    },
    {
      label: "Citation Validity",
      value: isRetrievalOnly
        ? "Pending"
        : formatPctOrNa(m.citationValidityRate, "N/A"),
      sub: isRetrievalOnly
        ? "Deterministic verifier"
        : `AI-isms: ${(m.aiIsmCount ?? 0).toFixed(2)}`,
    },
  ];

  return (
    <div className="space-y-4 rounded-folio border border-rule-subtle bg-dossier p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule-subtle pb-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-crimson">
            Track II · Blind External Red-Team
          </p>
          <h3 className="mt-0.5 font-display text-xl font-medium text-ink-primary">
            Zero-Visibility Open-World Benchmark
          </h3>
        </div>
        <span className="font-mono text-xs text-ink-muted">
          {track.totalCases} cases · Provider: {track.providers.join(", ")}
        </span>
      </div>

      <p className="text-xs leading-relaxed text-ink-secondary">
        {track.methodology}
      </p>

      <p className="rounded-folio border border-rule-subtle bg-paper px-3 py-2 font-mono text-[11px] text-ink-muted">
        Metric Exclusion Note: <span className="text-ink-primary">Topic Recall@5</span> and{" "}
        <span className="text-ink-primary">Gold Doc Hit@5</span> are intentionally{" "}
        <span className="text-crimson">N/A (blind)</span> because external prompts have zero
        corpus visibility and open-world tags (<code className="text-ink-primary">expected_doc_ids: []</code>).
        Retrieval quality is audited via semantic <span className="text-ink-primary">Context Relevance (1–5)</span>.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-folio border border-rule-subtle bg-paper p-4"
          >
            <p className="font-mono text-[10px] uppercase text-ink-muted">
              {card.label}
            </p>
            <p className="mt-1 font-mono text-2xl font-medium text-ink-primary">
              {card.value}
            </p>
            <p className="mt-1 font-mono text-[10px] text-ink-secondary">
              {card.sub}
            </p>
          </div>
        ))}
      </div>

      {!isRetrievalOnly && b && (
        <BaselineComparisonTable aggregate={m} baseline={b} />
      )}

      {!isRetrievalOnly && (
        <div className="overflow-x-auto rounded-folio border border-rule-subtle bg-paper p-4">
          <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
            Blind External Breakdown by Category (Open-World Judge Metrics)
          </p>
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-rule-strong text-ink-muted">
                <th className="py-2 pr-4">Category</th>
                <th className="py-2 pr-4">Cases</th>
                <th className="py-2 pr-4">Context Rel.</th>
                <th className="py-2 pr-4">Citation Val.</th>
                <th className="py-2 pr-4">Faithfulness</th>
                <th className="py-2 pr-4">Answer Rel.</th>
                <th className="py-2">Persona Fidelity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule-subtle">
              {Object.entries(track.byCategory).map(([cat, cm]) => (
                <tr key={cat}>
                  <td className="py-2 pr-4 font-medium text-ink-primary">
                    {cat}
                  </td>
                  <td className="py-2 pr-4">{cm.count}</td>
                  <td className="py-2 pr-4">
                    {formatScore(cm.contextRelevance)}
                  </td>
                  <td className="py-2 pr-4">
                    {formatPctOrNa(cm.citationValidityRate, "N/A")}
                  </td>
                  <td className="py-2 pr-4">{formatScore(cm.faithfulness)}</td>
                  <td className="py-2 pr-4">
                    {formatScore(cm.answerRelevance)}
                  </td>
                  <td className="py-2">{formatScore(cm.personaFidelity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function LegacyScoreboard({ report }: { report: EvalReport }) {
  return (
    <div className="mt-5 space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-folio border border-rule-subtle bg-paper p-4">
          <p className="font-mono text-[10px] uppercase text-ink-muted">
            Topic Recall@5
          </p>
          <p className="mt-1 font-mono text-2xl font-medium text-ink-primary">
            {formatPctOrNa(report.aggregate.topicRecallAt5)}
          </p>
        </div>
        <div className="rounded-folio border border-rule-subtle bg-paper p-4">
          <p className="font-mono text-[10px] uppercase text-ink-muted">
            Gold Doc Hit@5
          </p>
          <p className="mt-1 font-mono text-2xl font-medium text-ink-primary">
            {formatPctOrNa(report.aggregate.docHitAt5)}
          </p>
        </div>
        <div className="rounded-folio border border-rule-subtle bg-paper p-4">
          <p className="font-mono text-[10px] uppercase text-ink-muted">
            Faithfulness (1–5)
          </p>
          <p className="mt-1 font-mono text-2xl font-medium text-ink-primary">
            {report.aggregate.faithfulness !== undefined &&
            report.aggregate.faithfulness !== null
              ? report.aggregate.faithfulness.toFixed(2)
              : "Pending API Eval"}
          </p>
        </div>
        <div className="rounded-folio border border-rule-subtle bg-paper p-4">
          <p className="font-mono text-[10px] uppercase text-ink-muted">
            Persona Fidelity (1–5)
          </p>
          <p className="mt-1 font-mono text-2xl font-medium text-ink-primary">
            {report.aggregate.personaFidelity !== undefined &&
            report.aggregate.personaFidelity !== null
              ? report.aggregate.personaFidelity.toFixed(2)
              : "Pending API Eval"}
          </p>
        </div>
      </div>

      {report.bySplit && Object.keys(report.bySplit).length > 0 && (
        <div className="overflow-x-auto rounded-folio border border-rule-subtle bg-paper p-4">
          <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em] text-crimson">
            Leak-Free Generalization: Dev vs. Held-Out vs. Blind External
          </p>
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-rule-strong text-ink-muted">
                <th className="py-2 pr-4">Split</th>
                <th className="py-2 pr-4">Cases</th>
                <th className="py-2 pr-4">Topic Recall@5</th>
                <th className="py-2 pr-4">Gold Doc Hit@5</th>
                {report.mode !== "retrieval_only" && (
                  <>
                    <th className="py-2 pr-4">Faithfulness</th>
                    <th className="py-2">Persona Fidelity</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-rule-subtle">
              {Object.entries(report.bySplit).map(([splitName, m]) => (
                <tr key={splitName}>
                  <td className="py-2 pr-4 font-medium text-ink-primary">
                    {formatSplitLabel(splitName)}
                  </td>
                  <td className="py-2 pr-4">{m.count}</td>
                  <td className="py-2 pr-4">
                    {formatPctOrNa(m.topicRecallAt5)}
                  </td>
                  <td className="py-2 pr-4">{formatPctOrNa(m.docHitAt5)}</td>
                  {report.mode !== "retrieval_only" && (
                    <>
                      <td className="py-2 pr-4">
                        {m.faithfulness?.toFixed(2) ?? "—"}
                      </td>
                      <td className="py-2">
                        {m.personaFidelity?.toFixed(2) ?? "—"}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function EvalArchitectureView() {
  const [report, setReport] = useState<EvalReport | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/eval")
      .then((res) => res.json())
      .then((data) => {
        if (data.available) setReport(data.report);
        else setMessage(data.message ?? "No evaluation report found.");
      })
      .catch(() => setMessage("Failed to load evaluation report."));
  }, []);

  const pipelineStages = [
    {
      step: "01",
      title: "Fast Tier · Inquiry Planner",
      detail:
        "Classifies topic, flags post-2015 / false-premise / jailbreak probes, and plans 1–3 archival queries.",
    },
    {
      step: "02",
      title: "Multi-Query Hybrid RAG",
      detail:
        "Parallel Dense Cosine (gemini-embedding-001, 768d) + BM25 RRF fusion capped at 2 chunks per source.",
    },
    {
      step: "03",
      title: "Reasoning · LKY Synthesis",
      detail:
        "Synthesizes Lee Kuan Yew's prose with inline [n] citations + deterministic citation & AI-ism checks.",
    },
    {
      step: "04",
      title: "Critic Gate + 1x Best-of-Two",
      detail:
        "Cross-family Critic scores 100-pt rubric; <80 or fabrication triggers 1x surgical patch with auto-rollback.",
    },
  ];

  const hasTrackData = Boolean(
    report?.byTrack &&
      (report.byTrack.ground_truth || report.byTrack.blind_external),
  );
  const isRetrievalOnly = report?.mode === "retrieval_only";

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-8">
      <section className="rounded-card border border-rule-subtle bg-folio p-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-crimson">
          System Architecture
        </p>
        <h2 className="mt-1 font-display text-2xl font-medium text-ink-primary">
          Multi-Stage Hybrid RAG Pipeline
        </h2>

        <div className="mt-5 grid gap-3 md:grid-cols-4">
          {pipelineStages.map((stage, i) => (
            <div
              key={stage.step}
              className="relative rounded-folio border border-rule-subtle bg-paper p-4"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-medium text-crimson">
                  STAGE {stage.step}
                </span>
                {i < pipelineStages.length - 1 && (
                  <ArrowRight className="hidden h-3.5 w-3.5 text-ink-muted md:block" />
                )}
              </div>
              <h3 className="mt-2 font-display text-base font-medium text-ink-primary">
                {stage.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                {stage.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-card border border-rule-subtle bg-folio p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule-subtle pb-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-crimson">
              Automated Two-Track Benchmark
            </p>
            <h2 className="mt-1 font-display text-2xl font-medium text-ink-primary">
              RAG &amp; Persona Evaluation Scoreboard
            </h2>
          </div>
          {report && (
            <span className="font-mono text-xs text-ink-muted">
              Mode: {report.mode} · {report.completedCases ?? report.totalCases}/
              {report.totalCases} cases
              {report.status === "in_progress" ? " (in progress)" : ""}
            </span>
          )}
        </div>

        {!report ? (
          <div className="mt-4 rounded-folio border border-rule-subtle bg-dossier p-4 text-sm text-ink-secondary">
            {message ?? "Loading evaluation metrics..."}
          </div>
        ) : hasTrackData ? (
          <div className="mt-5 space-y-6">
            <div className="rounded-folio border-l-2 border-crimson bg-paper px-4 py-3 text-xs leading-relaxed text-ink-secondary">
              <span className="font-mono font-medium uppercase tracking-[0.08em] text-ink-primary">
                Two-Track Evaluation Protocol:
              </span>{" "}
              <strong>Track I (Ground-Truth)</strong> scores corpus-aligned
              inquiries (Dev + Held-Out) on deterministic Retrieval Recall (
              <code className="text-ink-primary">Topic Recall@5</code>,{" "}
              <code className="text-ink-primary">Gold Doc Hit@5</code>) and
              Judge quality. <strong>Track II (Blind External Red-Team)</strong>{" "}
              evaluates unseen open-world prompts authored with zero corpus
              visibility, substituting semantic{" "}
              <code className="text-ink-primary">Context Relevance (1–5)</code>{" "}
              for internal taxonomy matching.
            </div>

            {report.byTrack?.ground_truth && (
              <GroundTruthTrackSection
                track={report.byTrack.ground_truth}
                isRetrievalOnly={isRetrievalOnly}
              />
            )}

            {report.byTrack?.blind_external && (
              <BlindExternalTrackSection
                track={report.byTrack.blind_external}
                isRetrievalOnly={isRetrievalOnly}
              />
            )}

            <p className="font-mono text-[11px] text-ink-muted">
              Run <code className="text-ink-primary">npm run eval:gt</code> or{" "}
              <code className="text-ink-primary">npm run eval:compare</code> with{" "}
              <code className="text-ink-primary">GEMINI_API_KEY</code> or{" "}
              <code className="text-ink-primary">OPENROUTER_API_KEY</code> to
              reproduce both tracks with Blind A/B Pairwise Baseline comparisons.
            </p>
          </div>
        ) : (
          <LegacyScoreboard report={report} />
        )}
      </section>
    </div>
  );
}
