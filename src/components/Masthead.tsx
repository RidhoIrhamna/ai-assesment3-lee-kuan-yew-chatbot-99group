"use client";

import { BookOpen, MessageSquareQuote, BarChart3, PanelLeft } from "lucide-react";
import type { ActiveTab, HealthInfo } from "@/lib/types";

interface MastheadProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  health: HealthInfo | null;
  onToggleMobileSidebar: () => void;
}

export function Masthead({
  activeTab,
  onSelectTab,
  health,
  onToggleMobileSidebar,
}: MastheadProps) {
  const isReady = health?.apiKeyConfigured ?? false;
  const retrievalLabel =
    health?.retrievalMode === "hybrid"
      ? "Hybrid RAG (Dense + BM25)"
      : "BM25 Archive Index";

  const tabs: { id: ActiveTab; label: string; icon: typeof MessageSquareQuote }[] = [
    { id: "dialogue", label: "Dialogue", icon: MessageSquareQuote },
    { id: "corpus", label: "Archival Corpus", icon: BookOpen },
    { id: "eval", label: "Eval & Architecture", icon: BarChart3 },
  ];

  return (
    <header className="border-b border-rule-strong bg-folio">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={onToggleMobileSidebar}
              className="mt-1 inline-flex h-9 w-9 items-center justify-center rounded-editorial border border-rule-strong bg-paper text-ink-primary hover:bg-dossier lg:hidden"
              aria-label="Toggle archival dossier"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-muted">
                The LKY Archive · 1923–2015 · 99 Group Challenge
              </p>
              <h1 className="font-display text-2xl font-medium tracking-tight text-ink-primary sm:text-[1.75rem]">
                What Would Lee Kuan Yew Do?
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-editorial border border-rule-subtle bg-dossier px-2.5 py-1 font-mono text-[11px] text-ink-secondary">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  health?.retrievalMode === "hybrid" ? "bg-status-ok" : "bg-status-warn"
                }`}
              />
              {retrievalLabel}
            </span>

            {health && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-editorial border px-2.5 py-1 font-mono text-[11px] ${
                  isReady
                    ? "border-rule-subtle bg-folio text-status-ok"
                    : "border-rule-strong bg-crimson-soft text-crimson"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isReady ? "bg-status-ok" : "bg-crimson"
                  }`}
                />
                {isReady
                  ? `${(health.provider ?? "llm").toUpperCase()} · ${health.models.reasoning}`
                  : "API Key Required"}
              </span>
            )}
          </div>
        </div>

        <nav
          className="-mb-px flex gap-6 overflow-x-auto border-t border-rule-subtle pt-1"
          aria-label="Primary sections"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-1 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "border-crimson text-ink-primary"
                    : "border-transparent text-ink-muted hover:border-rule-strong hover:text-ink-primary"
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
