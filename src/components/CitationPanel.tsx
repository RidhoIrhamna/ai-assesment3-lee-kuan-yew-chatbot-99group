"use client";

import { ChevronDown, ChevronUp, FileText } from "lucide-react";
import type { CitationItem } from "@/lib/types";

interface CitationPanelProps {
  citations: CitationItem[];
  expanded: boolean;
  highlightedIndex: number | null;
  onToggleExpand: () => void;
}

export function CitationPanel({
  citations,
  expanded,
  highlightedIndex,
  onToggleExpand,
}: CitationPanelProps) {
  if (citations.length === 0) return null;

  return (
    <div className="mt-4 border-t border-rule-subtle pt-3">
      <button
        type="button"
        onClick={onToggleExpand}
        className="flex w-full items-center justify-between text-left text-xs font-medium text-ink-secondary hover:text-ink-primary"
      >
        <span className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em]">
          <FileText className="h-3.5 w-3.5 text-crimson" />
          Archival Sources & Excerpts ({citations.length})
        </span>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-ink-muted" />
        ) : (
          <ChevronDown className="h-4 w-4 text-ink-muted" />
        )}
      </button>

      {expanded && (
        <div className="mt-3 grid gap-2.5">
          {citations.map((c) => {
            const isHighlighted = highlightedIndex === c.index;
            return (
              <div
                key={`${c.chunkId}-${c.index}`}
                className={`rounded-folio border p-3.5 transition-colors ${
                  isHighlighted
                    ? "border-crimson bg-crimson-soft/45"
                    : "border-rule-subtle bg-dossier/70"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-editorial bg-crimson px-1.5 font-mono text-[11px] font-medium text-folio">
                      [{c.index}]
                    </span>
                    <h4 className="font-display text-sm font-medium text-ink-primary">
                      {c.title}
                    </h4>
                  </div>

                  <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted">
                    <span>{c.year}</span>
                    <span>·</span>
                    <span>{c.sourceType}</span>
                    <span>·</span>
                    <span>RRF {c.rrfScore.toFixed(4)}</span>
                  </div>
                </div>

                <p className="mt-1 font-mono text-[10px] text-ink-muted">
                  Origin: {c.sourceOrigin}
                </p>

                <blockquote className="mt-2 border-l-2 border-rule-strong pl-3 text-xs leading-relaxed text-ink-secondary">
                  {c.excerpt}
                </blockquote>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
