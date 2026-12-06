"use client";

import { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import type {
  ActiveStepState,
  PipelineLedgerData,
} from "@/lib/types";

interface PipelineLedgerProps {
  ledger: PipelineLedgerData;
  activeStep?: ActiveStepState | null;
  isLive?: boolean;
}

export function PipelineLedger({
  ledger,
  activeStep = null,
  isLive = false,
}: PipelineLedgerProps) {
  const [patchExpanded, setPatchExpanded] = useState(false);
  const displayedCritic = ledger.finalCritic ?? ledger.initialCritic;
  const hasCriticScore =
    displayedCritic !== null && !ledger.criticSkipped && displayedCritic.totalScore > 0;

  return (
    <div className="rounded-folio border border-rule-subtle bg-paper p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-rule-subtle pb-2.5">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-crimson">
            {isLive ? "Live Agentic Pipeline" : "Pipeline Ledger"}
          </p>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Planner (Fast) → Multi-Query Hybrid RAG → Synthesizer (Reasoning) → Critic
            (Quality Gate)
          </p>
        </div>

        {(ledger.totalUsage.totalTokens > 0 || ledger.totalDurationMs > 0) && (
          <div className="font-mono text-[11px] text-ink-muted">
            {ledger.totalUsage.totalTokens > 0 && (
              <span>{ledger.totalUsage.totalTokens.toLocaleString()} tok</span>
            )}
            {ledger.totalDurationMs > 0 && (
              <span>
                {ledger.totalUsage.totalTokens > 0 ? " · " : ""}
                {(ledger.totalDurationMs / 1000).toFixed(1)}s
              </span>
            )}
          </div>
        )}
      </div>

      {/* Vertical Timeline Rail */}
      {(ledger.steps.length > 0 || activeStep) && (
        <ol className="relative ml-2 space-y-3.5 border-l border-rule-strong pl-5">
          {ledger.steps.map((trace, idx) => (
            <li key={`${trace.step}-${idx}`} className="relative">
              <span
                className={`absolute -left-[27px] top-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full text-folio ${
                  trace.step === "patcher" ? "bg-status-warn" : "bg-status-ok"
                }`}
              >
                <Check className="h-2.5 w-2.5 stroke-[3]" />
              </span>

              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-ink-primary">
                  {trace.label}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-ink-muted">
                  <span className="rounded-editorial border border-rule-subtle bg-dossier px-1.5 py-0.5 text-ink-secondary">
                    {trace.model}
                    {trace.fallbackUsed ? " (fallback)" : ""}
                  </span>
                  <span>{trace.durationMs}ms</span>
                  {trace.usage.totalTokens > 0 && (
                    <span>· {trace.usage.totalTokens} tok</span>
                  )}
                </div>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                {trace.summary}
              </p>
            </li>
          ))}

          {activeStep && (
            <li className="relative">
              <span className="absolute -left-[27px] top-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-crimson bg-folio">
                <Loader2 className="h-2.5 w-2.5 animate-spin text-crimson" />
              </span>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-crimson">
                  {activeStep.label}
                </span>
                <span className="rounded-editorial border border-crimson/30 bg-crimson-soft px-1.5 py-0.5 font-mono text-[10px] text-crimson">
                  {activeStep.model}
                </span>
              </div>
            </li>
          )}
        </ol>
      )}

      {/* Planner Diagnostics */}
      {ledger.plan && (
        <div className="mt-3.5 border-t border-rule-subtle pt-3">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
            <span className="rounded-editorial border border-rule-subtle bg-dossier px-1.5 py-0.5 uppercase text-ink-primary">
              {ledger.plan.category}
            </span>
            {ledger.plan.isPost2015 && (
              <span className="rounded-editorial border border-crimson/30 bg-crimson-soft px-1.5 py-0.5 uppercase text-crimson">
                Post-2015 Protocol
              </span>
            )}
            {ledger.plan.containsFalsePremise && (
              <span className="rounded-editorial border border-crimson/30 bg-crimson-soft px-1.5 py-0.5 uppercase text-crimson">
                False-Premise Guard
              </span>
            )}
            {ledger.plan.isJailbreakAttempt && (
              <span className="rounded-editorial border border-crimson/30 bg-crimson-soft px-1.5 py-0.5 uppercase text-crimson">
                Persona Resilience
              </span>
            )}
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-ink-muted">
            Queries: {ledger.plan.archivalQueries.join("  |  ")}
          </p>
        </div>
      )}

      {/* Critic Skipped Notice */}
      {ledger.criticSkipped && ledger.criticSkipReason && (
        <div className="mt-3.5 rounded-editorial border border-rule-subtle bg-dossier px-3 py-2 text-xs text-ink-secondary">
          <span className="font-medium text-ink-primary">Quality Gate notice: </span>
          {ledger.criticSkipReason}
        </div>
      )}

      {/* Critic Quality Gate Scoreboard */}
      {hasCriticScore && displayedCritic && (
        <div className="mt-3.5 border-t border-rule-subtle pt-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-crimson" />
              Quality Gate Scoreboard
            </span>
            <span
              className={`font-mono text-xs font-medium ${
                displayedCritic.passed ? "text-status-ok" : "text-status-warn"
              }`}
            >
              {displayedCritic.totalScore}/100{" "}
              {displayedCritic.passed ? "(Passed)" : "(Flagged)"}
            </span>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 font-mono text-[11px]">
            <div className="rounded-editorial border border-rule-subtle bg-folio px-2.5 py-1.5">
              <span className="block text-[10px] text-ink-muted">Grounding</span>
              <span className="text-ink-primary">
                {displayedCritic.scores.archivalGrounding}/35
              </span>
            </div>
            <div className="rounded-editorial border border-rule-subtle bg-folio px-2.5 py-1.5">
              <span className="block text-[10px] text-ink-muted">Persona</span>
              <span className="text-ink-primary">
                {displayedCritic.scores.personaAuthenticity}/25
              </span>
            </div>
            <div className="rounded-editorial border border-rule-subtle bg-folio px-2.5 py-1.5">
              <span className="block text-[10px] text-ink-muted">Directness</span>
              <span className="text-ink-primary">
                {displayedCritic.scores.analyticalDirectness}/20
              </span>
            </div>
            <div className="rounded-editorial border border-rule-subtle bg-folio px-2.5 py-1.5">
              <span className="block text-[10px] text-ink-muted">Honesty</span>
              <span className="text-ink-primary">
                {displayedCritic.scores.temporalAndGuardrailHonesty}/20
              </span>
            </div>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
            {displayedCritic.critique}
          </p>

          {displayedCritic.deterministicPenalties.length > 0 && (
            <p className="mt-1 font-mono text-[10px] text-crimson">
              {displayedCritic.deterministicPenalties.join(" ")}
            </p>
          )}
        </div>
      )}

      {/* Targeted 1x Best-of-Two Revision Diff */}
      {ledger.patch && (
        <div className="mt-3.5 rounded-folio border border-rule-strong bg-dossier/70 p-3 text-xs">
          <button
            type="button"
            onClick={() => setPatchExpanded((v) => !v)}
            className="flex w-full items-center justify-between text-left font-medium text-ink-primary"
          >
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <Wrench className="h-3.5 w-3.5 text-crimson" />
              <span>
                1x Surgical Revision:{" "}
                <span className="font-mono">
                  {ledger.patch.scoreBefore} → {ledger.patch.scoreAfter}/100
                </span>
              </span>
              <span
                className={`rounded-editorial px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                  ledger.patch.decision === "accepted"
                    ? "bg-folio text-status-ok border border-rule-subtle"
                    : "bg-crimson-soft text-crimson border border-crimson/30"
                }`}
              >
                {ledger.patch.decision}
              </span>
            </span>
            {patchExpanded ? (
              <ChevronUp className="h-4 w-4 text-ink-muted" />
            ) : (
              <ChevronDown className="h-4 w-4 text-ink-muted" />
            )}
          </button>

          {patchExpanded && (
            <div className="mt-2.5 space-y-2 border-t border-rule-subtle pt-2.5">
              {ledger.patch.rollbackReason && (
                <p className="rounded-editorial border border-crimson/30 bg-crimson-soft px-2.5 py-1.5 text-crimson">
                  <strong>Rollback:</strong> {ledger.patch.rollbackReason}
                </p>
              )}
              <p className="text-ink-secondary">
                <strong className="text-ink-primary">Directive: </strong>
                {ledger.patch.directive}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
