"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { PersonaLibrary } from "@/lib/prompts/persona-library";

interface CorpusDoc {
  doc_id: string;
  title: string;
  source_type: string;
  year: number;
  era: string;
  topics: string[];
  source_origin: string;
  url?: string;
  content: string;
}

const ERA_LABELS: Record<string, string> = {
  all: "All Eras",
  founding_1959_1965: "Founding (1959–1965)",
  nation_building_1966_1990: "Nation-Building (1966–1990)",
  statesman_1991_2015: "Senior Statesman (1991–2015)",
};

export function CorpusBrowser() {
  const [subView, setSubView] = useState<"archives" | "playbooks">("archives");
  const [docs, setDocs] = useState<CorpusDoc[]>([]);
  const [personaLibrary, setPersonaLibrary] = useState<PersonaLibrary | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [eraFilter, setEraFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/corpus")
      .then((res) => res.json())
      .then((data) => {
        setDocs(data.documents ?? []);
        setPersonaLibrary(data.personaLibrary ?? null);
      })
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return docs.filter((doc) => {
      if (eraFilter !== "all" && doc.era !== eraFilter) return false;
      if (typeFilter !== "all" && doc.source_type !== typeFilter) return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.content.toLowerCase().includes(q) ||
        doc.topics.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [docs, query, eraFilter, typeFilter]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8">
      <div className="border-b border-rule-subtle pb-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-crimson">
              Knowledge &amp; Personalization Inventory
            </p>
            <h2 className="mt-1 font-display text-2xl font-medium text-ink-primary">
              {subView === "archives"
                ? `Curated Lee Kuan Yew Corpus (${docs.length} Documents)`
                : "LKY Personalization & Topic Playbook Library"}
            </h2>
          </div>

          <div className="inline-flex rounded-folio border border-rule-strong bg-dossier p-1 font-mono text-xs">
            <button
              type="button"
              onClick={() => setSubView("archives")}
              className={`rounded-editorial px-3 py-1.5 transition-colors ${
                subView === "archives"
                  ? "bg-folio font-medium text-crimson border border-rule-subtle"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              Primary Archives ({docs.length})
            </button>
            <button
              type="button"
              onClick={() => setSubView("playbooks")}
              className={`rounded-editorial px-3 py-1.5 transition-colors ${
                subView === "playbooks"
                  ? "bg-folio font-medium text-crimson border border-rule-subtle"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              Persona &amp; Topic Playbooks
            </button>
          </div>
        </div>

        <p className="mt-2 text-sm text-ink-secondary">
          {subView === "archives"
            ? "Verified speeches, parliamentary debates, interviews, and memoir passages from National Archives of Singapore and published works (1959–2013)."
            : "Structured rhetorical discipline, verified mental models, and domain-specific analytical playbooks dynamically injected into Step 3 (Synthesizer) and Step 4 (Critic)."}
        </p>

        {subView === "archives" && (
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search titles, topics, or archival text..."
                className="w-full rounded-folio border border-rule-strong bg-folio py-2 pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-muted focus:border-crimson focus:outline-none"
              />
            </div>

            <select
              value={eraFilter}
              onChange={(e) => setEraFilter(e.target.value)}
              className="rounded-folio border border-rule-strong bg-folio px-3 py-2 text-xs text-ink-primary focus:border-crimson focus:outline-none"
            >
              {Object.entries(ERA_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-folio border border-rule-strong bg-folio px-3 py-2 text-xs uppercase text-ink-primary focus:border-crimson focus:outline-none"
            >
              <option value="all">All Types</option>
              <option value="speech">Speech</option>
              <option value="memoir">Memoir</option>
              <option value="interview">Interview</option>
              <option value="article">Article</option>
            </select>
          </div>
        )}
      </div>

      {loading ? (
        <p className="py-10 text-sm text-ink-muted">Loading archival inventory...</p>
      ) : subView === "archives" ? (
        <div className="mt-6 space-y-3">
          {filtered.map((doc) => {
            const open = expandedId === doc.doc_id;
            return (
              <div
                key={doc.doc_id}
                className="rounded-folio border border-rule-subtle bg-folio p-4 transition-colors hover:border-rule-strong"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(open ? null : doc.doc_id)}
                  className="w-full text-left"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-lg font-medium text-ink-primary">
                      {doc.title}
                    </h3>
                    <span className="font-mono text-xs text-crimson">
                      {doc.year} · {doc.source_type.toUpperCase()}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-ink-muted">
                    {doc.source_origin}
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {doc.topics.map((topic) => (
                      <span
                        key={topic}
                        className="rounded-editorial border border-rule-subtle bg-dossier px-2 py-0.5 font-mono text-[10px] text-ink-secondary"
                      >
                        {topic}
                      </span>
                    ))}
                  </div>
                </button>

                {open && (
                  <div className="mt-4 whitespace-pre-line border-t border-rule-subtle pt-3 text-sm leading-relaxed text-ink-secondary">
                    {doc.content}
                  </div>
                )}
              </div>
            );
          })}
          {filtered.length === 0 && (
            <p className="py-8 text-sm text-ink-muted">
              No archival documents match your filter.
            </p>
          )}
        </div>
      ) : personaLibrary ? (
        <div className="mt-6 space-y-8">
          {/* Voice Principles & Contrasts */}
          <section className="grid gap-6 md:grid-cols-2">
            <div className="rounded-card border border-rule-subtle bg-folio p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-crimson">
                Rhetorical Discipline
              </p>
              <h3 className="mt-1 font-display text-lg font-medium text-ink-primary">
                LKY Voice Principles
              </h3>
              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-secondary">
                {personaLibrary.voicePrinciples.map((rule, idx) => (
                  <li key={idx} className="flex gap-2">
                    <span className="font-mono text-crimson">{idx + 1}.</span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-card border border-rule-subtle bg-folio p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-crimson">
                Anti-Caricature Guard
              </p>
              <h3 className="mt-1 font-display text-lg font-medium text-ink-primary">
                Generic AI vs. Authentic Statesman
              </h3>
              <div className="mt-3 space-y-3">
                {personaLibrary.rhetoricalContrasts.slice(0, 3).map((c, idx) => (
                  <div
                    key={idx}
                    className="rounded-editorial border border-rule-subtle bg-paper p-3 text-xs"
                  >
                    <p className="text-crimson">
                      <span className="font-mono uppercase">Avoid: </span>
                      {c.avoid}
                    </p>
                    <p className="mt-1.5 text-ink-primary">
                      <span className="font-mono uppercase text-status-ok">Prefer: </span>
                      {c.prefer}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Verified Mental Models */}
          <section>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-crimson">
              Analytical Frameworks
            </p>
            <h3 className="mt-1 font-display text-xl font-medium text-ink-primary">
              Verified LKY Mental Models ({personaLibrary.verifiedMentalModels.length})
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {personaLibrary.verifiedMentalModels.map((m) => (
                <div
                  key={m.name}
                  className="rounded-folio border border-rule-subtle bg-folio p-4"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h4 className="font-display text-base font-medium text-ink-primary">
                      {m.name}
                    </h4>
                    <span className="font-mono text-[10px] text-ink-muted">
                      {m.origin}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                    {m.principle}
                  </p>
                  <p className="mt-2 font-mono text-[10px] text-crimson">
                    Applies to: {m.whenToApply}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* 6 Topic Reinforcement Playbooks */}
          <section>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-crimson">
              Domain Playbooks
            </p>
            <h3 className="mt-1 font-display text-xl font-medium text-ink-primary">
              Topic Reinforcement Playbooks (6 Categories)
            </h3>
            <div className="mt-3 space-y-3">
              {Object.entries(personaLibrary.topicPlaybooks).map(([key, pb]) => (
                <div
                  key={key}
                  className="rounded-folio border border-rule-subtle bg-folio p-5"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule-subtle pb-2">
                    <h4 className="font-display text-lg font-medium text-ink-primary">
                      {pb.label}
                    </h4>
                    <span className="font-mono text-[11px] uppercase text-crimson">
                      category: {key}
                    </span>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-ink-primary">
                    <strong className="font-medium">Analytical Lens: </strong>
                    {pb.analyticalLens}
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 text-xs text-ink-secondary">
                    <div>
                      <p className="font-mono text-[10px] uppercase text-ink-muted">
                        Key Trade-offs
                      </p>
                      <ul className="mt-1 list-disc space-y-1 pl-4">
                        {pb.keyTradeoffs.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-mono text-[10px] uppercase text-ink-muted">
                        Signature Anchors
                      </p>
                      <ul className="mt-1 list-disc space-y-1 pl-4">
                        {pb.signatureAnchors.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <p className="mt-3 rounded-editorial border border-rule-subtle bg-dossier px-3 py-2 text-xs text-ink-secondary">
                    <strong className="font-medium text-crimson">Pitfall to Avoid: </strong>
                    {pb.pitfallsToAvoid}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
