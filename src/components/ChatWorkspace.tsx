"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
} from "lucide-react";
import type {
  ActiveStepState,
  DialogueTurn,
  HealthInfo,
  PipelineLedgerData,
} from "@/lib/types";
import { CitationPanel } from "./CitationPanel";
import { PipelineLedger } from "./PipelineLedger";
import { STARTER_PROMPTS } from "./SidebarDossier";

interface ChatWorkspaceProps {
  turns: DialogueTurn[];
  isLoading: boolean;
  liveLedger: PipelineLedgerData | null;
  liveActiveStep: ActiveStepState | null;
  error: string | null;
  showTrace: boolean;
  health: HealthInfo | null;
  onSend: (question: string) => Promise<void>;
}

function renderProseWithCitations(
  text: string,
  validIndices: Set<number>,
  onCitationClick: (index: number) => void,
) {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  return paragraphs.map((paragraph, pIdx) => {
    const tokens = paragraph.split(/(\[\d+\])/g);
    return (
      <p
        key={pIdx}
        className="font-display text-[17px] leading-[1.72] text-ink-primary [&:not(:first-child)]:mt-4"
      >
        {tokens.map((token, tIdx) => {
          const match = /^\[(\d+)\]$/.exec(token);
          if (match) {
            const num = Number.parseInt(match[1], 10);
            if (validIndices.has(num)) {
              return (
                <button
                  key={tIdx}
                  type="button"
                  onClick={() => onCitationClick(num)}
                  className="mx-0.5 inline-flex -translate-y-0.5 items-center rounded-editorial border border-crimson/30 bg-crimson-soft px-1 py-0.5 font-mono text-[11px] font-medium leading-none text-crimson transition-colors hover:bg-crimson hover:text-folio"
                  title={`Inspect archival source [${num}]`}
                >
                  [{num}]
                </button>
              );
            }
          }
          return <span key={tIdx}>{token}</span>;
        })}
      </p>
    );
  });
}

export function ChatWorkspace({
  turns,
  isLoading,
  liveLedger,
  liveActiveStep,
  error,
  showTrace,
  health,
  onSend,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState("");
  const [expandedCitations, setExpandedCitations] = useState<Record<string, boolean>>({});
  const [expandedLedgers, setExpandedLedgers] = useState<Record<string, boolean>>({});
  const [highlightedCitation, setHighlightedCitation] = useState<{
    turnId: string;
    index: number;
  } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, isLoading, liveLedger?.steps.length, liveActiveStep?.step]);

  async function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    setInput("");
    await onSend(trimmed);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-120px)] flex-1 flex-col bg-paper">
      <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-8">
        {health && !health.apiKeyConfigured && (
          <div className="mb-6 rounded-folio border border-crimson/40 bg-crimson-soft p-4 text-sm text-ink-primary">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-crimson" />
              <div>
                <p className="font-medium text-crimson">
                  API key is not configured yet
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  Add <code className="font-mono">OPENROUTER_API_KEY</code> (Free Tier) or{" "}
                  <code className="font-mono">GEMINI_API_KEY</code> to{" "}
                  <code className="font-mono">.env.local</code> (or Netlify site
                  environment variables) and restart the server. Meanwhile, you can still
                  browse the {health.docCount || 60}-document Archival Corpus and inspect
                  the Eval &amp; Architecture view.
                </p>
              </div>
            </div>
          </div>
        )}

        {turns.length === 0 ? (
          <div className="rounded-card border border-rule-subtle bg-folio p-6 sm:p-8">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-crimson">
              4-Step Agentic Archival Dialogue
            </p>
            <h2 className="mt-2 font-display text-2xl font-medium text-ink-primary">
              Ask Lee Kuan Yew on Governance, Geopolitics, and Survival
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
              Each inquiry runs through a live 4-step pipeline: Inquiry Analyzer (Fast
              Tier) → Multi-Query Hybrid RAG (Dense + BM25 RRF) → LKY Persona Synthesizer
              (Reasoning Tier) → Cross-Family Quality Gate Critic with 1x Best-of-Two
              revision.
            </p>

            <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
              {STARTER_PROMPTS.slice(0, 4).map((prompt) => (
                <button
                  key={prompt.label}
                  type="button"
                  onClick={() => void onSend(prompt.question)}
                  className="rounded-folio border border-rule-subtle bg-paper p-3.5 text-left transition-colors hover:border-crimson/50 hover:bg-folio"
                >
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-crimson">
                    {prompt.category}
                  </span>
                  <p className="mt-1 text-sm font-medium text-ink-primary">
                    {prompt.label}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-ink-muted">
                    {prompt.question}
                  </p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            {turns.map((turn) => {
              if (turn.role === "user") {
                return (
                  <div key={turn.id} className="border-l-2 border-crimson py-1 pl-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
                      Inquiry
                    </p>
                    <p className="mt-1 text-base font-medium leading-relaxed text-ink-primary">
                      {turn.content}
                    </p>
                  </div>
                );
              }

              const citations = turn.citations ?? [];
              const validSet = new Set(citations.map((c) => c.index));
              const isCitationsOpen = expandedCitations[turn.id] ?? false;
              const isLedgerOpen = expandedLedgers[turn.id] ?? showTrace;
              const criticScore =
                turn.ledger && !turn.ledger.criticSkipped
                  ? (turn.ledger.finalCritic ?? turn.ledger.initialCritic)?.totalScore
                  : null;

              return (
                <article
                  key={turn.id}
                  className="rounded-card border border-rule-subtle bg-folio p-6 shadow-[0_1px_2px_rgba(24,23,21,0.04)]"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-rule-subtle pb-2.5">
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-crimson">
                      Lee Kuan Yew · Archival Synthesis
                    </span>
                    {turn.telemetry && (
                      <span className="font-mono text-[10px] text-ink-muted">
                        {turn.telemetry.provider.toUpperCase()} ·{" "}
                        {turn.telemetry.retrievalMode.toUpperCase()} ·{" "}
                        {turn.telemetry.latencyMs}ms
                        {criticScore ? ` · Gate ${criticScore}/100` : ""}
                      </span>
                    )}
                  </div>

                  <div>
                    {renderProseWithCitations(turn.content, validSet, (index) => {
                      setExpandedCitations((prev) => ({ ...prev, [turn.id]: true }));
                      setHighlightedCitation({ turnId: turn.id, index });
                    })}
                  </div>

                  {turn.ledger && (
                    <div className="mt-4 border-t border-rule-subtle pt-3">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedLedgers((prev) => ({
                            ...prev,
                            [turn.id]: !isLedgerOpen,
                          }))
                        }
                        className="flex w-full items-center justify-between text-left text-xs font-medium text-ink-secondary hover:text-ink-primary"
                      >
                        <span className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em]">
                          <Activity className="h-3.5 w-3.5 text-crimson" />
                          Pipeline Ledger ({turn.ledger.steps.length} steps
                          {criticScore ? ` · ${criticScore}/100` : ""}
                          {turn.ledger.totalUsage.totalTokens > 0
                            ? ` · ${turn.ledger.totalUsage.totalTokens.toLocaleString()} tok`
                            : ""}
                          )
                        </span>
                        {isLedgerOpen ? (
                          <ChevronUp className="h-4 w-4 text-ink-muted" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-ink-muted" />
                        )}
                      </button>

                      {isLedgerOpen && (
                        <div className="mt-3">
                          <PipelineLedger ledger={turn.ledger} />
                        </div>
                      )}
                    </div>
                  )}

                  <CitationPanel
                    citations={citations}
                    expanded={isCitationsOpen}
                    highlightedIndex={
                      highlightedCitation?.turnId === turn.id
                        ? highlightedCitation.index
                        : null
                    }
                    onToggleExpand={() =>
                      setExpandedCitations((prev) => ({
                        ...prev,
                        [turn.id]: !isCitationsOpen,
                      }))
                    }
                  />
                </article>
              );
            })}

            {isLoading && liveLedger && (
              <PipelineLedger
                ledger={liveLedger}
                activeStep={liveActiveStep}
                isLive={true}
              />
            )}
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-folio border border-crimson/50 bg-crimson-soft p-3.5 text-xs text-crimson">
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <div className="sticky bottom-0 border-t border-rule-strong bg-folio/95 backdrop-blur-sm">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mx-auto max-w-3xl px-4 py-3.5 sm:px-8"
        >
          <div className="flex items-end gap-3 rounded-folio border border-rule-strong bg-paper p-2 focus-within:border-crimson">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask Lee Kuan Yew about governance, geopolitics, economics, leadership, or modern challenges..."
              className="max-h-36 min-h-[44px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none"
              disabled={isLoading}
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-editorial bg-crimson px-4 text-xs font-medium text-folio transition-colors hover:bg-crimson-hover disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span>Ask LKY</span>
              <CornerDownLeft className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-ink-muted">
            Press Enter to submit · Shift+Enter for newline · Grounded in 1959–2013
            primary records
          </p>
        </form>
      </div>
    </div>
  );
}
