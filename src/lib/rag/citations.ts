import type { RetrievedChunk } from "./retriever";

export interface CitationItem {
  index: number;
  chunkId: string;
  docId: string;
  title: string;
  year: number;
  sourceType: string;
  sourceOrigin: string;
  url?: string;
  topics: string[];
  excerpt: string;
  rrfScore: number;
  denseScore: number | null;
  bm25Score: number;
}

export interface CitationAnalysis {
  usedIndices: number[];
  invalidIndices: number[];
  validityRate: number;
  citations: CitationItem[];
}

/**
 * Extracts bracketed inline citations like [1], [1][2], or [1, 2]
 * and maps them strictly to the retrieved archival chunks.
 */
export function extractAndValidateCitations(
  answerText: string,
  retrieved: RetrievedChunk[],
): CitationAnalysis {
  const seen = new Set<number>();
  const usedOrder: number[] = [];

  const groupRegex = /\[([0-9,\s]+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = groupRegex.exec(answerText)) !== null) {
    const parts = match[1].split(",").map((s) => Number.parseInt(s.trim(), 10));
    for (const num of parts) {
      if (!Number.isNaN(num) && !seen.has(num)) {
        seen.add(num);
        usedOrder.push(num);
      }
    }
  }

  const validIndices: number[] = [];
  const invalidIndices: number[] = [];
  for (const num of usedOrder) {
    if (num >= 1 && num <= retrieved.length) {
      validIndices.push(num);
    } else {
      invalidIndices.push(num);
    }
  }

  const totalReferenced = validIndices.length + invalidIndices.length;
  const validityRate = totalReferenced === 0 ? 1 : validIndices.length / totalReferenced;

  // Present cited sources first, or top 3 retrieved excerpts if model omitted inline markers
  const indicesToShow =
    validIndices.length > 0
      ? validIndices
      : retrieved.slice(0, Math.min(3, retrieved.length)).map((_, i) => i + 1);

  const citations: CitationItem[] = indicesToShow.map((idx) => {
    const item = retrieved[idx - 1];
    return {
      index: idx,
      chunkId: item.chunk.chunk_id,
      docId: item.chunk.doc_id,
      title: item.chunk.title,
      year: item.chunk.year,
      sourceType: item.chunk.source_type,
      sourceOrigin: item.chunk.source_origin,
      url: item.chunk.url,
      topics: item.chunk.topics,
      excerpt: item.chunk.text,
      rrfScore: Number(item.rrfScore.toFixed(5)),
      denseScore: item.denseScore !== null ? Number(item.denseScore.toFixed(4)) : null,
      bm25Score: Number(item.bm25Score.toFixed(3)),
    };
  });

  return {
    usedIndices: validIndices,
    invalidIndices,
    validityRate: Number(validityRate.toFixed(4)),
    citations,
  };
}

const AI_ISM_PATTERNS = [
  /\bthat(?:'s| is) a (?:great|excellent|wonderful|fascinating|thoughtful) question\b/i,
  /\bcertainly!/i,
  /\babsolutely!/i,
  /\bi would be happy to\b/i,
  /\bas an ai\b/i,
  /\bas lee kuan yew\b/i,
  /\bin conclusion,\b/i,
];

export function countAiIsms(text: string): number {
  let count = 0;
  for (const pattern of AI_ISM_PATTERNS) {
    if (pattern.test(text)) count += 1;
  }
  return count;
}
