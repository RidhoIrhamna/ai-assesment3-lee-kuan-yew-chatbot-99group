import fs from "node:fs";
import path from "node:path";
import { CONFIG } from "../config";
import { embedBatch, isGeminiConfigured } from "../gemini";
import {
  CorpusDatasetSchema,
  HybridIndexSchema,
  type CorpusDocument,
  type HybridIndex,
  type IndexedChunk,
} from "../ingestion/schema";
import { scoreBm25, tokenize } from "./bm25";

export interface RetrievedChunk {
  chunk: IndexedChunk;
  rank: number;
  rrfScore: number;
  denseScore: number | null;
  bm25Score: number;
}

export interface RetrievalResult {
  query: string;
  mode: "hybrid" | "bm25";
  lowConfidence: boolean;
  items: RetrievedChunk[];
}

export interface RetrieveOptions {
  topK?: number;
  maxChunksPerDoc?: number;
  forceBm25Only?: boolean;
}

let cachedIndex: HybridIndex | null = null;
let cachedCorpus: CorpusDocument[] | null = null;

export function loadHybridIndex(): HybridIndex {
  if (cachedIndex) return cachedIndex;
  const indexPath = path.join(process.cwd(), "data", "index", "index.json");
  if (!fs.existsSync(indexPath)) {
    throw new Error(
      `Index file not found at ${indexPath}. Run \`npm run build:index\` first.`,
    );
  }
  const parsed = HybridIndexSchema.parse(
    JSON.parse(fs.readFileSync(indexPath, "utf-8")),
  );
  cachedIndex = parsed;
  return parsed;
}

export function clearIndexCache(): void {
  cachedIndex = null;
  cachedCorpus = null;
}

export function listCorpusDocuments(): CorpusDocument[] {
  if (cachedCorpus) return cachedCorpus;
  const corpusPath = path.join(process.cwd(), "data", "corpus", "lky_corpus.json");
  if (!fs.existsSync(corpusPath)) return [];
  const parsed = CorpusDatasetSchema.parse(
    JSON.parse(fs.readFileSync(corpusPath, "utf-8")),
  );
  cachedCorpus = parsed;
  return parsed;
}

export function getCorpusSummary() {
  const index = loadHybridIndex();
  const docs = listCorpusDocuments();
  const byType: Record<string, number> = {};
  const byEra: Record<string, number> = {};
  for (const doc of docs) {
    byType[doc.source_type] = (byType[doc.source_type] ?? 0) + 1;
    byEra[doc.era] = (byEra[doc.era] ?? 0) + 1;
  }
  return {
    docCount: index.doc_count,
    chunkCount: index.chunk_count,
    hasEmbeddings: index.has_embeddings,
    embeddingModel: index.embedding_model,
    builtAt: index.built_at,
    byType,
    byEra,
  };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export interface FusionCandidate {
  chunk: IndexedChunk;
  denseScore: number | null;
  bm25Score: number;
}

/**
 * Pure RRF + diversity-aware selection helper (easy to unit test deterministically).
 */
export function fuseAndSelectChunks(
  candidates: FusionCandidate[],
  options: {
    topK: number;
    maxChunksPerDoc: number;
    useDense: boolean;
    rrfK?: number;
  },
): RetrievedChunk[] {
  const rrfK = options.rrfK ?? 60;
  const bm25Sorted = [...candidates].sort((a, b) => b.bm25Score - a.bm25Score);
  const bm25Ranks = new Map<string, number>();
  bm25Sorted.forEach((item, idx) => {
    bm25Ranks.set(item.chunk.chunk_id, idx + 1);
  });

  const denseRanks = new Map<string, number>();
  if (options.useDense) {
    const denseSorted = [...candidates].sort(
      (a, b) => (b.denseScore ?? -1) - (a.denseScore ?? -1),
    );
    denseSorted.forEach((item, idx) => {
      denseRanks.set(item.chunk.chunk_id, idx + 1);
    });
  }

  const scored = candidates.map((item) => {
    const bm25Rank = bm25Ranks.get(item.chunk.chunk_id) ?? candidates.length;
    const bm25Contribution = 1 / (rrfK + bm25Rank);

    let rrfScore: number;
    if (options.useDense) {
      const denseRank = denseRanks.get(item.chunk.chunk_id) ?? candidates.length;
      const denseContribution = 1 / (rrfK + denseRank);
      rrfScore = 0.6 * denseContribution + 0.4 * bm25Contribution;
    } else {
      rrfScore = bm25Contribution;
    }

    return {
      chunk: item.chunk,
      rrfScore,
      denseScore: item.denseScore,
      bm25Score: item.bm25Score,
    };
  });

  scored.sort((a, b) => b.rrfScore - a.rrfScore);

  const selected: RetrievedChunk[] = [];
  const docCounts = new Map<string, number>();

  for (const item of scored) {
    if (selected.length >= options.topK) break;
    const count = docCounts.get(item.chunk.doc_id) ?? 0;
    if (count >= options.maxChunksPerDoc) continue;

    docCounts.set(item.chunk.doc_id, count + 1);
    selected.push({
      ...item,
      rank: selected.length + 1,
    });
  }

  return selected;
}

const MAX_CACHE_ENTRIES = 200;
const queryEmbeddingCache = new Map<string, number[]>();

export function clearQueryEmbeddingCache(): void {
  queryEmbeddingCache.clear();
}

async function getQueryEmbeddingsBatch(
  queries: string[],
  forceBm25Only: boolean,
  indexHasEmbeddings: boolean,
): Promise<Array<number[] | null>> {
  if (forceBm25Only || !indexHasEmbeddings || !isGeminiConfigured() || queries.length === 0) {
    return queries.map(() => null);
  }

  const normalized = queries.map((q) => q.trim().toLowerCase());
  const missingTexts: string[] = [];
  const missingKeys: string[] = [];
  const seenMissing = new Set<string>();

  for (let i = 0; i < queries.length; i++) {
    const key = normalized[i];
    if (!queryEmbeddingCache.has(key) && !seenMissing.has(key)) {
      seenMissing.add(key);
      missingKeys.push(key);
      missingTexts.push(queries[i]);
    }
  }

  if (missingTexts.length > 0) {
    try {
      const vectors = await embedBatch(missingTexts, "RETRIEVAL_QUERY");
      for (let i = 0; i < missingKeys.length; i++) {
        if (queryEmbeddingCache.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = queryEmbeddingCache.keys().next().value;
          if (oldestKey !== undefined) {
            queryEmbeddingCache.delete(oldestKey);
          }
        }
        queryEmbeddingCache.set(missingKeys[i], vectors[i]);
      }
    } catch {
      // Fall back gracefully to BM25 for uncached queries if embedding call fails
    }
  }

  return normalized.map((key) => queryEmbeddingCache.get(key) ?? null);
}

function scoreChunksForQuery(
  index: HybridIndex,
  query: string,
  queryEmbedding: number[] | null,
  topK: number,
  maxChunksPerDoc: number,
): RetrievalResult {
  const queryTokens = tokenize(query);
  const useDense = queryEmbedding !== null;

  const candidates: FusionCandidate[] = index.chunks.map((chunk) => {
    const bm25Score = scoreBm25(
      queryTokens,
      chunk.tokens,
      index.idf,
      index.avg_doc_length,
    );
    const denseScore =
      useDense && queryEmbedding && chunk.embedding
        ? cosineSimilarity(queryEmbedding, chunk.embedding)
        : null;

    return {
      chunk,
      bm25Score,
      denseScore,
    };
  });

  const items = fuseAndSelectChunks(candidates, {
    topK,
    maxChunksPerDoc,
    useDense,
  });

  const topBm25 = items[0]?.bm25Score ?? 0;
  const topDense = items[0]?.denseScore ?? 0;
  const lowConfidence = useDense ? topDense < 0.45 && topBm25 < 1.2 : topBm25 < 1.0;

  return {
    query,
    mode: useDense ? "hybrid" : "bm25",
    lowConfidence,
    items,
  };
}

export async function retrieveChunks(
  query: string,
  options: RetrieveOptions = {},
): Promise<RetrievalResult> {
  const index = loadHybridIndex();
  const topK = options.topK ?? CONFIG.topK;
  const maxChunksPerDoc = options.maxChunksPerDoc ?? CONFIG.maxChunksPerDoc;
  const [queryEmbedding] = await getQueryEmbeddingsBatch(
    [query],
    Boolean(options.forceBm25Only),
    index.has_embeddings,
  );

  return scoreChunksForQuery(index, query, queryEmbedding, topK, maxChunksPerDoc);
}

/**
 * Multi-query hybrid retrieval: embeds up to 3 planned archival queries in a
 * single batched API call (+ bounded cache), scores in parallel, merges via
 * RRF boost, and enforces the per-document diversity cap.
 */
export async function retrieveMultiQuery(
  queries: string[],
  options: RetrieveOptions = {},
): Promise<RetrievalResult> {
  const cleanQueries = queries
    .map((q) => q.trim())
    .filter(Boolean)
    .slice(0, 3);

  if (cleanQueries.length <= 1) {
    return retrieveChunks(cleanQueries[0] ?? "", options);
  }

  const index = loadHybridIndex();
  const topK = options.topK ?? CONFIG.topK;
  const maxChunksPerDoc = options.maxChunksPerDoc ?? CONFIG.maxChunksPerDoc;

  const embeddings = await getQueryEmbeddingsBatch(
    cleanQueries,
    Boolean(options.forceBm25Only),
    index.has_embeddings,
  );

  const perQueryResults = cleanQueries.map((q, idx) =>
    scoreChunksForQuery(
      index,
      q,
      embeddings[idx] ?? null,
      topK + 3,
      maxChunksPerDoc + 1,
    ),
  );

  const merged = new Map<
    string,
    {
      item: RetrievedChunk;
      aggRrf: number;
      hitCount: number;
      bestDense: number | null;
      bestBm25: number;
    }
  >();

  let anyHybrid = false;
  for (const res of perQueryResults) {
    if (res.mode === "hybrid") anyHybrid = true;
    for (const item of res.items) {
      const existing = merged.get(item.chunk.chunk_id);
      if (!existing) {
        merged.set(item.chunk.chunk_id, {
          item,
          aggRrf: item.rrfScore,
          hitCount: 1,
          bestDense: item.denseScore,
          bestBm25: item.bm25Score,
        });
      } else {
        existing.aggRrf += item.rrfScore * 0.65;
        existing.hitCount += 1;
        existing.bestBm25 = Math.max(existing.bestBm25, item.bm25Score);
        if (item.denseScore !== null) {
          existing.bestDense =
            existing.bestDense === null
              ? item.denseScore
              : Math.max(existing.bestDense, item.denseScore);
        }
      }
    }
  }

  const ranked = Array.from(merged.values()).sort((a, b) => b.aggRrf - a.aggRrf);
  const selected: RetrievedChunk[] = [];
  const docCounts = new Map<string, number>();

  for (const entry of ranked) {
    if (selected.length >= topK) break;
    const count = docCounts.get(entry.item.chunk.doc_id) ?? 0;
    if (count >= maxChunksPerDoc) continue;

    docCounts.set(entry.item.chunk.doc_id, count + 1);
    selected.push({
      chunk: entry.item.chunk,
      rank: selected.length + 1,
      rrfScore: entry.aggRrf,
      denseScore: entry.bestDense,
      bm25Score: entry.bestBm25,
    });
  }

  const topBm25 = selected[0]?.bm25Score ?? 0;
  const topDense = selected[0]?.denseScore ?? 0;
  const lowConfidence = anyHybrid
    ? topDense < 0.45 && topBm25 < 1.2
    : topBm25 < 1.0;

  return {
    query: cleanQueries.join(" | "),
    mode: anyHybrid ? "hybrid" : "bm25",
    lowConfidence,
    items: selected,
  };
}
