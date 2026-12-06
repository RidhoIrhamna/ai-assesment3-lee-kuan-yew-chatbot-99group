"use client";

import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";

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
  baselineAggregate?: Record<string, number>;
  bySplit?: Record<string, Record<string, number | null>>;
  byCategory: Record<string, Record<string, number | null>>;
}

function formatPctOrNa(val: number | null | undefined): string {
  if (val === null || val === undefined) return "N/A (blind)";
  return `${(val * 100).toFixed(1)}%`;
}

function formatSplitLabel(splitName: string): string {
  if (splitName === "held_out") return "Held-Out (Unseen)";
  if (splitName === "blind_external") return "Blind External (Red-Team)";
  return "Dev Set";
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
              Automated Benchmark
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
        ) : (
          <div className="mt-5 space-y-6">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-folio border border-rule-subtle bg-paper p-4">
                <p className="font-mono text-[10px] uppercase text-ink-muted">
                  Topic Recall@5
                </p>
                <p className="mt-1 font-mono text-2xl font-medium text-ink-primary">
                  {(report.aggregate.topicRecallAt5 ?? 0) !== null
                    ? formatPctOrNa(report.aggregate.topicRecallAt5)
                    : "—"}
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
                            <td className="py-2">{m.personaFidelity?.toFixed(2) ?? "—"}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-rule-strong text-ink-muted">
                    <th className="py-2 pr-4">Category</th>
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
                  {Object.entries(report.byCategory).map(([cat, m]) => (
                    <tr key={cat}>
                      <td className="py-2.5 pr-4 font-medium text-ink-primary">{cat}</td>
                      <td className="py-2.5 pr-4">{m.count}</td>
                      <td className="py-2.5 pr-4">
                        {formatPctOrNa(m.topicRecallAt5)}
                      </td>
                      <td className="py-2.5 pr-4">{formatPctOrNa(m.docHitAt5)}</td>
                      {report.mode !== "retrieval_only" && (
                        <>
                          <td className="py-2.5 pr-4">
                            {m.faithfulness?.toFixed(2) ?? "—"}
                          </td>
                          <td className="py-2.5">{m.personaFidelity?.toFixed(2) ?? "—"}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="font-mono text-[11px] text-ink-muted">
              Run <code className="text-ink-primary">npm run eval:compare</code> with{" "}
              <code className="text-ink-primary">OPENROUTER_API_KEY</code> or{" "}
              <code className="text-ink-primary">GEMINI_API_KEY</code> set to populate full
              LLM-as-a-Judge &amp; Baseline vs. Hybrid RAG comparison scores.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
