import type { CorpusDocument } from "./schema";

export interface RawChunk {
  chunk_id: string;
  doc_id: string;
  chunk_index: number;
  title: string;
  source_type: CorpusDocument["source_type"];
  year: number;
  era: CorpusDocument["era"];
  topics: string[];
  source_origin: string;
  url?: string;
  text: string;
  contextual_text: string;
}

export interface ChunkingOptions {
  targetChars?: number;
  maxChars?: number;
  overlapChars?: number;
}

const DEFAULT_TARGET_CHARS = 750;
const DEFAULT_MAX_CHARS = 1000;
const DEFAULT_OVERLAP_CHARS = 120;

function splitOversizedParagraph(paragraph: string, maxChars: number): string[] {
  if (paragraph.length <= maxChars) return [paragraph];
  const sentences = paragraph.split(/(?<=[.!?])\s+/);
  const parts: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if (!sentence.trim()) continue;
    if (current.length + sentence.length + 1 <= maxChars) {
      current = current ? `${current} ${sentence}` : sentence;
    } else {
      if (current) parts.push(current);
      if (sentence.length > maxChars) {
        // Hard slice only as last resort for unusually long sentences
        for (let i = 0; i < sentence.length; i += maxChars) {
          parts.push(sentence.slice(i, i + maxChars).trim());
        }
        current = "";
      } else {
        current = sentence;
      }
    }
  }
  if (current) parts.push(current);
  return parts;
}

function getTrailingOverlap(text: string, overlapChars: number): string {
  if (overlapChars <= 0 || text.length <= overlapChars) return "";
  const slice = text.slice(-overlapChars);
  const firstSpace = slice.indexOf(" ");
  return firstSpace >= 0 ? slice.slice(firstSpace + 1).trim() : slice.trim();
}

export function formatContextualHeader(doc: CorpusDocument): string {
  const topicsStr = doc.topics.join(", ");
  return `[${doc.title} | ${doc.year} | ${doc.source_type} | ${doc.source_origin} | Topics: ${topicsStr}]`;
}

/**
 * Structure-aware chunking: preserves paragraph and sentence boundaries
 * while adding controlled overlap and a lightweight contextual header.
 */
export function chunkDocument(
  doc: CorpusDocument,
  options: ChunkingOptions = {},
): RawChunk[] {
  const targetChars = options.targetChars ?? DEFAULT_TARGET_CHARS;
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;
  const overlapChars = options.overlapChars ?? DEFAULT_OVERLAP_CHARS;

  const rawParagraphs = doc.content
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const units = rawParagraphs.flatMap((p) => splitOversizedParagraph(p, maxChars));
  const groupedTexts: string[] = [];
  let buffer = "";

  for (const unit of units) {
    const candidate = buffer ? `${buffer}\n\n${unit}` : unit;
    if (candidate.length <= targetChars || (!buffer && candidate.length <= maxChars)) {
      buffer = candidate;
    } else {
      if (buffer) {
        groupedTexts.push(buffer);
      }
      const overlap = buffer ? getTrailingOverlap(buffer, overlapChars) : "";
      buffer = overlap && overlap.length + unit.length + 2 <= maxChars
        ? `${overlap}\n\n${unit}`
        : unit;
    }
  }
  if (buffer) {
    groupedTexts.push(buffer);
  }

  const header = formatContextualHeader(doc);
  return groupedTexts.map((text, index) => ({
    chunk_id: `${doc.doc_id}__c${String(index).padStart(2, "0")}`,
    doc_id: doc.doc_id,
    chunk_index: index,
    title: doc.title,
    source_type: doc.source_type,
    year: doc.year,
    era: doc.era,
    topics: doc.topics,
    source_origin: doc.source_origin,
    url: doc.url,
    text,
    contextual_text: `${header}\n${text}`,
  }));
}
