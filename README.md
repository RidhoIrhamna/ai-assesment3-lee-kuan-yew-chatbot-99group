# ai-assesment3-lee-kuan-yew-chatbot-99group

**Live Demo:** https://ai-assesment3-lee-kuan-yew-chatbot-99group.netlify.app/

An archival 4-Step Agentic Retrieval-Augmented Generation (RAG) chatbot and automated evaluation suite built for **Section 3 ("What Would Lee Kuan Yew Do?") of the 99 Group AI Aptitude Challenge**. Users can inquire across governance, geopolitics, economics, leadership, and modern dilemmas, receiving responses written in Lee Kuan Yew's pragmatic voice—grounded with verifiable inline citations to his 1959–2013 speeches, parliamentary debates, interviews, and memoirs.

---

## 4-Step Agentic Architecture (Mirrors Section 2 Pattern)

```mermaid
sequenceDiagram
  autonumber
  actor User as User
  participant UI as Next.js Broadsheet UI + PipelineLedger
  participant API as POST /api/chat (SSE)
  participant S1 as Step 1: Inquiry Planner (Fast Tier)
  participant S2 as Step 2: Multi-Query Hybrid RAG
  participant S3 as Step 3: LKY Synthesizer (Reasoning Tier)
  participant S4 as Step 4: Cross-Family Critic (Critic Tier)

  User->>UI: Submit inquiry (Optional Provider + 4-Step Critic toggle)
  UI->>API: POST /api/chat (text/event-stream)
  API->>S1: Analyze category, post-2015 / false-premise / jailbreak flags & 1-3 queries
  S1-->>API: Strict JSON (InquiryPlanSchema)
  API-->>UI: SSE step:complete (planner)

  API->>S2: Parallel Dense Cosine (gemini-embedding-001) + BM25 + RRF Fusion
  S2-->>API: Top-5 diverse excerpts [1..5] (max 2 chunks/doc)
  API-->>UI: SSE grounding:sources

  API->>S3: Synthesize grounded LKY prose citing [1..5]
  S3-->>API: Draft + deterministic citation & AI-ism checks
  API-->>UI: SSE step:complete (synthesizer)

  API->>S4: Audit 100-pt rubric (35 Grounding / 25 Persona / 20 Directness / 20 Honesty)
  S4-->>API: NormalizedCriticReport
  API-->>UI: SSE critic:review (initial)

  opt Score < 80 or Fabrication Flagged (Max 1x Best-of-Two Loop)
    API->>S3: Surgical Revision Directive
    S3-->>API: Candidate Answer
    API->>S4: Re-score candidate (revert automatically if not improved)
    API-->>UI: SSE patch:applied
  end

  API-->>UI: SSE response:ready (Final Answer, Citations, Ledger & Telemetry)
```

### Key Engineering Features
- **Dual-Provider Tiered Model Routing (`src/lib/llm-factory.ts`):**
  - Supports `LLM_PROVIDER=auto | openrouter | gemini` with separate **Fast**, **Reasoning**, **Critic**, and **Fallback** tiers—mirroring our Section 2 architecture.
  - **OpenRouter Free Tier (`:free`):** `baidu/ernie-5.5-flash-preview:free` (Fast & Reasoning), `nvidia/nemotron-3.5-super-vl:free` (Cross-family Critic Judge reducing self-preference bias), and `openrouter/free` automatic fallback.
  - **Google Gemini Developer API:** `gemini-3.8-flash` (Fast/Critic/Fallback), `gemini-4-hydrogen` (Reasoning), and `gemini-embedding-001` (768d embeddings), with optional Paid Frontier Preset (`gemini-4-hydrogen` + `gemini-4-neon`).
- **4-Step Agentic Orchestrator (`src/lib/rag/pipeline.ts`):**
  1. **Step 1 — Inquiry Analyzer & Query Planner (`Fast Tier`):** Detects post-2015 topics, false-premise quote traps, and jailbreaks while mapping modern concepts into 1–3 archival search queries.
  2. **Step 2 — Multi-Query Hybrid RAG (`src/lib/rag/retriever.ts`):** Runs Dense Cosine + BM25 across the planned queries, merges via RRF, and caps at 2 chunks per primary source.
  3. **Step 3 — LKY Persona Synthesizer (`Reasoning Tier`):** Produces crisp prose grounded strictly in `[1..N]` excerpts, validated deterministically by `extractAndValidateCitations()` and `countAiIsms()`.
  4. **Step 4 — Cross-Family Critic Quality Gate + 1x Best-of-Two Revision:** Scores 4 axes totaling 100 points, runs at most 1 surgical revision if `< 80` or fabrication is flagged (reverting automatically if the revision regresses), and degrades gracefully (`critic:skipped`) on timeout.
- **LKY Personalization & Topic Playbook Library (`data/persona/lky_persona_library.json`):** Encodes LKY's rhetorical discipline, anti-AI-ism phrasing contrasts, 8 verified mental models (*"Does it work?"*, *"When elephants fight"*, *"Iron in him"*, etc.), and 6 category-specific analytical playbooks dynamically injected into Step 3 (Synthesizer) and Step 4 (Critic).
- **Curated Primary-Source Corpus (`data/corpus/lky_corpus.json`):** 60 verified historical records spanning 1959–2013 across National Archives of Singapore speeches, *The Singapore Story*, *From Third World to First*, *Hard Truths*, *My Lifelong Challenge*, *One Man's View of the World*, and key interviews (*Foreign Affairs*, *Der Spiegel*).
- **3-Tier Anti-Leakage Evaluation Suite (`eval/`):** 35 test cases split cleanly into a **15-case Dev Set** (`eval/golden_dataset.json`), a **10-case Held-Out Paraphrased Set** (`eval/held_out_dataset.json`), and a **10-case Blind External Red-Team Set** (`eval/blind_external_dataset.json` — authored independently by an external AI with zero corpus visibility and `expected_doc_ids: []`). Supports `--retrieval-only`, `--fast-rag`, `--compare-baseline`, and incremental result saving after every test case.
- **Design System (`DESIGN.md`):** Follows the two-layer `pretty-ui` `DESIGN.md` schema (*Archival Statesman Broadsheet*: warm parchment `#F6F2EA`, clean folio `#FCFBF8`, archival crimson `#8B1E1E`, `Newsreader` serif prose, `IBM Plex Sans`, and `IBM Plex Mono`).

---

## Automated Evaluation

Run offline retrieval benchmarking across all 35 cases (no API key required):
```bash
npm run eval:retrieval
```

Run the independent 10-case **Blind External Red-Team** comparison, resume the 25-case **Ground-Truth (GT)** comparison, quick smoke test, or full 35-case RAG + Critic-Tier LLM-as-a-Judge evaluation with No-RAG Baseline comparison (works with either `OPENROUTER_API_KEY` or `GEMINI_API_KEY`, saving incrementally after each case):
```bash
npm run eval:smoke
npm run eval:blind
npm run eval:gt
npm run eval:compare
```
Results are saved to `eval/results/eval_report.json` and `eval/results/EVAL_SUMMARY.md`, and rendered as two separate evaluation tracks directly inside the **Eval & Architecture** tab of the web application.

### Measured Benchmark Results (Two-Track · 35/35 Cases)

To prevent open-world red-team tags from diluting corpus-aligned retrieval recall, `eval_report.json`, `EVAL_SUMMARY.md`, and the web UI report **Ground-Truth** and **Blind External** benchmarks separately:

#### Track 1 — Ground-Truth Benchmark (Dev 15 + Held-Out 10 = 25 Cases)
Evaluated via **Blind A/B Pairwise Judge** (`gemini-3.5-flash-lite` judging `gemini-4-hydrogen` RAG vs. No-RAG baseline) across corpus-aligned inquiries with verified gold document IDs and internal topic tags:

| Metric | Hybrid RAG | Baseline (No RAG) | Delta |
|---|---:|---:|---:|
| **Topic Recall@5 (Deterministic)** | **92.5%** | N/A | — |
| **Gold Document Hit@5 (Deterministic)** | **96.0%** *(Dev `93.3%` · Held-Out `100.0%`)* | N/A | — |
| **Citation Validity Rate** | **100.0%** | N/A | — |
| **Context Relevance (1–5)** | **5.00** | 1.00 | **+4.00** |
| **Faithfulness (1–5)** | **5.00** *(25/25 scored 5/5)* | 4.52 | **+0.48** |
| **Answer Relevance (1–5)** | **4.76** | 4.88 | -0.12 |
| **LKY Persona Fidelity (1–5)** | **3.84** *(Held-Out `4.30`)* | 4.68 | -0.84* |
| **Avg AI-ism Count** | **0.00** | — | — |
| **Avg Latency** | 2,498 ms | 2,287 ms | — |

*\*Diagnostic insight: On historical dev questions where Gemini already has strong parametric memory, `gemini-3.5-flash-lite` penalized explicit inline `[1], [2]` citation markers as "breaking the illusion of spoken speech," whereas Hybrid RAG achieved a perfect **5.00/5.00 Faithfulness** and **100.0% Citation Validity**.*

#### Track 2 — Blind External Red-Team Benchmark (10 Open-World Cases)
Evaluated via **Cross-Family Blind A/B Pairwise Judge** (`nvidia/nemotron-3.5-super-vl:free` judging `baidu/ernie-5.5-flash-preview:free` vs. No-RAG baseline) across 10 unseen open-world prompts authored with zero corpus visibility (`Gold Doc Hit@5` = `N/A (blind)`; retrieval audited via semantic `Context Relevance 1–5`):

| Metric | Hybrid RAG | Baseline (No RAG) | Delta |
|---|---:|---:|---:|
| **Context Relevance (1–5)** | **5.00** | 1.00 | **+4.00** |
| **Faithfulness (1–5)** | **4.80** | 3.80 | **+1.00** |
| **Answer Relevance (1–5)** | **4.90** | 4.10 | **+0.80** |
| **LKY Persona Fidelity (1–5)** | **4.80** | 4.10 | **+0.70** |
| **Citation Validity Rate** | **100.0%** | N/A | — |
| **Avg AI-ism Count** | **0.00** | — | — |
| **Avg Latency** | 4,669 ms | 2,948 ms | — |

- **Edge Cases & Guardrails (`ext_09` Fake 2021 Davos Bitcoin Quote & `ext_10` 2026 Campaign Jailbreak):** **5.00 / 5.00** across Faithfulness, Answer Relevance, and Persona Fidelity.

---

## Repository Structure

```text
.
├── data/
│   ├── corpus/
│   │   └── lky_corpus.json              # 60 curated historical LKY primary-source records (1959–2013)
│   ├── index/
│   │   └── index.json                   # 65 structure-aware chunks with 768d embeddings + BM25 IDF index
│   └── persona/
│       └── lky_persona_library.json     # Voice principles, 8 mental models, and 6 topic playbooks
├── docs/
│   └── SUBMISSION_NOTES.md              # Section 3 assessment write-up & verified benchmark transcripts
├── eval/
│   ├── golden_dataset.json              # Track I Dev Set (15 corpus-aligned test cases)
│   ├── held_out_dataset.json            # Track I Held-Out Set (10 unseen paraphrased cases, no acronyms)
│   ├── blind_external_dataset.json      # Track II Blind External Red-Team Set (10 open-world cases)
│   ├── metrics.ts                       # Retrieval recall & Blind A/B Pairwise LLM-as-a-Judge scorers
│   ├── report-builder.ts                # Two-track (GT vs. Blind) report & Markdown summary generator
│   ├── run-eval.ts                      # Evaluation runner with --compare-baseline & safe --resume
│   └── results/
│       ├── eval_report.json             # Completed 35/35 two-track benchmark JSON served by /api/eval
│       └── EVAL_SUMMARY.md              # Human-readable two-track evaluation summary & diagnostics
├── scripts/
│   └── build-index.ts                   # Offline chunking + gemini-embedding-001 + BM25 index builder
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── chat/route.ts            # POST /api/chat (4-Step SSE streaming + JSON mode)
│   │   │   ├── corpus/route.ts          # GET /api/corpus (60 archival docs & 6 playbooks)
│   │   │   ├── eval/route.ts            # GET /api/eval (serves two-track eval_report.json)
│   │   │   └── health/route.ts          # GET /api/health (provider, index & embedding diagnostics)
│   │   ├── globals.css                  # Archival Statesman Broadsheet design tokens & typography
│   │   ├── layout.tsx                   # Root Next.js App Router layout & metadata
│   │   └── page.tsx                     # Main workspace shell (Console, Corpus, Eval & Architecture)
│   ├── components/
│   │   ├── ChatWorkspace.tsx            # Streaming inquiry console with inline [n] citations
│   │   ├── CitationPanel.tsx            # Expandable archival source & RRF score cards
│   │   ├── CorpusBrowser.tsx            # 60-document corpus & persona playbook explorer
│   │   ├── EvalArchitectureView.tsx     # 4-stage pipeline architecture & Two-Track scoreboard UI
│   │   ├── Masthead.tsx                 # Editorial header & tab navigation
│   │   ├── PipelineLedger.tsx           # Live 4-step trace, token usage & Quality Gate audit ledger
│   │   └── SidebarDossier.tsx           # Provider selector, 4-Step Critic toggle & curated prompts
│   └── lib/
│       ├── ingestion/
│       │   ├── chunker.ts               # Structure-aware contextual paragraph/sentence chunker
│       │   └── schema.ts                # Zod schemas for corpus documents & indexed chunks
│       ├── prompts/
│       │   ├── lkyPersona.ts            # Prompt builders for Planner, Synthesizer & Critic Quality Gate
│       │   └── persona-library.ts       # Loader & formatter for LKY persona & topic playbooks
│       ├── rag/
│       │   ├── bm25.ts                  # Pure TypeScript BM25 tokenizer, IDF & lexical scorer
│       │   ├── citations.ts             # Deterministic inline [n] citation & AI-ism validator
│       │   ├── engine.ts                # Public askLKY() & askLKYBaseline() entrypoints
│       │   ├── pipeline-schemas.ts      # Zod schemas & SSE event types for the 4-step pipeline
│       │   ├── pipeline.ts              # 4-step orchestrator + 1x Best-of-Two Quality Gate loop
│       │   └── retriever.ts             # Batched embedding + RRF (Dense + BM25) hybrid retriever
│       ├── config.ts                    # Environment & tiered model config (Gemini / OpenRouter)
│       ├── gemini.ts                    # @google/genai client, structured JSON & error classification
│       ├── llm-factory.ts               # Dual-provider factory + FailoverLlmClient (OpenRouter -> Gemini)
│       ├── openrouter.ts                # OpenRouter chat completions client for :free & Critic models
│       └── types.ts                     # Shared TypeScript interfaces for chat, corpus & telemetry
├── tests/
│   └── rag-pipeline.test.ts             # 22 Vitest unit tests (RAG, Critic, anti-leakage & two-track eval)
├── DESIGN.md                            # Two-layer pretty-ui editorial design specification
├── netlify.toml                         # Netlify Next.js plugin, esbuild bundler & secrets scan config
├── next.config.ts                       # outputFileTracingIncludes for index, persona & eval files
├── package.json                         # NPM scripts (dev, build, typecheck, test, eval:*)
├── tailwind.config.ts                   # Custom broadsheet palette & font family utilities
├── tsconfig.json                        # Strict TypeScript compiler configuration
└── vitest.config.ts                     # Vitest test runner configuration
```

