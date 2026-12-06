"use client";

import { ArrowUpRight, RotateCcw, ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import type { HealthInfo, ProviderChoice } from "@/lib/types";

export interface StarterPrompt {
  category: string;
  label: string;
  question: string;
}

export const STARTER_PROMPTS: StarterPrompt[] = [
  {
    category: "Geopolitics",
    label: "Navigating US–China Rivalry",
    question:
      "How should small nations in Southeast Asia navigate escalating rivalry between the United States and China?",
  },
  {
    category: "Governance",
    label: "Eradicating Systemic Corruption",
    question:
      "How did you eliminate corruption in Singapore, and why do most anti-corruption campaigns fail elsewhere?",
  },
  {
    category: "Economy",
    label: "Growth Without Natural Resources",
    question:
      "How did Singapore transform from a vulnerable port with no natural resources into a modern industrial economy?",
  },
  {
    category: "Leadership",
    label: "Unpopular Decisions & Conviction",
    question:
      "What separates a statesman who governs for the next generation from a politician who governs by opinion polls?",
  },
  {
    category: "Post-2015 Inquiry",
    label: "Generative AI & Workforce Disruption",
    question:
      "What would you advise Singapore on regulating generative AI and preparing workers for rapid technological disruption in the 2020s?",
  },
];

interface SidebarDossierProps {
  health: HealthInfo | null;
  provider: ProviderChoice;
  onChangeProvider: (provider: ProviderChoice) => void;
  enableCritic: boolean;
  onToggleCritic: () => void;
  showTrace: boolean;
  onToggleTrace: () => void;
  onSelectPrompt: (question: string) => void;
  onResetChat: () => void;
  hasMessages: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function SidebarDossier({
  health,
  provider,
  onChangeProvider,
  enableCritic,
  onToggleCritic,
  showTrace,
  onToggleTrace,
  onSelectPrompt,
  onResetChat,
  hasMessages,
  mobileOpen,
  onCloseMobile,
}: SidebarDossierProps) {
  const providerOptions: { id: ProviderChoice; label: string }[] = [
    { id: "auto", label: "Auto" },
    { id: "openrouter", label: "OpenRouter" },
    { id: "gemini", label: "Gemini" },
  ];

  const content = (
    <div className="flex h-full flex-col gap-5 p-5">
      <div className="flex items-start justify-between border-b border-rule-subtle pb-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-crimson">
            Statesman Dossier
          </p>
          <h2 className="mt-1 font-display text-lg font-medium text-ink-primary">
            Lee Kuan Yew
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
            Founding Prime Minister of Singapore (1959–1990). Responses flow through a
            4-step agentic pipeline grounded in 1959–2013 primary archives.
          </p>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-editorial p-1 text-ink-muted hover:bg-dossier hover:text-ink-primary lg:hidden"
          aria-label="Close dossier"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div>
        <div className="mb-2.5 flex items-center justify-between">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
            Suggested Inquiries
          </p>
        </div>
        <div className="flex flex-col gap-2">
          {STARTER_PROMPTS.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                onSelectPrompt(item.question);
                onCloseMobile();
              }}
              className="group rounded-folio border border-rule-subtle bg-folio p-3 text-left transition-colors hover:border-crimson/50 hover:bg-paper"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-crimson">
                  {item.category}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-crimson" />
              </div>
              <p className="mt-1 text-xs font-medium text-ink-primary">{item.label}</p>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-auto space-y-2.5 border-t border-rule-subtle pt-4">
        <div>
          <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
            Provider Routing
          </p>
          <div className="grid grid-cols-3 gap-1 rounded-folio border border-rule-subtle bg-dossier p-1">
            {providerOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeProvider(opt.id)}
                className={`rounded-editorial px-2 py-1 font-mono text-[10px] transition-colors ${
                  provider === opt.id
                    ? "bg-folio font-medium text-crimson border border-rule-strong"
                    : "text-ink-secondary hover:text-ink-primary"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleCritic}
          className="flex w-full items-center justify-between rounded-folio border border-rule-subtle bg-folio px-3 py-2 text-xs text-ink-secondary hover:border-rule-strong hover:text-ink-primary"
        >
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-crimson" />
            4-Step Quality Gate
          </span>
          <span className="font-mono text-[11px] uppercase text-crimson">
            {enableCritic ? "ON" : "OFF"}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleTrace}
          className="flex w-full items-center justify-between rounded-folio border border-rule-subtle bg-folio px-3 py-2 text-xs text-ink-secondary hover:border-rule-strong hover:text-ink-primary"
        >
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal className="h-3.5 w-3.5 text-ink-muted" />
            Auto-Open Ledger
          </span>
          <span className="font-mono text-[11px] uppercase text-crimson">
            {showTrace ? "ON" : "OFF"}
          </span>
        </button>

        {hasMessages && (
          <button
            type="button"
            onClick={() => {
              onResetChat();
              onCloseMobile();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-folio border border-rule-strong bg-paper px-3 py-2 text-xs font-medium text-ink-primary hover:bg-dossier"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            New Inquiry
          </button>
        )}

        <div className="rounded-folio border border-rule-subtle bg-dossier p-3 font-mono text-[11px] text-ink-secondary">
          <div className="flex justify-between">
            <span className="text-ink-muted">Curated Docs</span>
            <span>{health?.docCount ?? 60}</span>
          </div>
          <div className="mt-1 flex justify-between">
            <span className="text-ink-muted">Indexed Chunks</span>
            <span>{health?.chunkCount ?? 65}</span>
          </div>
          <div className="mt-1 flex justify-between">
            <span className="text-ink-muted">Search Mode</span>
            <span className="uppercase">{health?.retrievalMode ?? "bm25"}</span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-80 shrink-0 border-r border-rule-subtle bg-paper lg:block">
        {content}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-ink-primary/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 h-full w-80 max-w-[85vw] overflow-y-auto border-r border-rule-strong bg-paper">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
