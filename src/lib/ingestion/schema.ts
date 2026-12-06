import { z } from "zod";

export const SourceTypeSchema = z.enum(["speech", "memoir", "interview", "article"]);
export type SourceType = z.infer<typeof SourceTypeSchema>;

export const EraSchema = z.enum([
  "founding_1959_1965",
  "nation_building_1966_1990",
  "statesman_1991_2015",
]);
export type Era = z.infer<typeof EraSchema>;

export const CorpusDocumentSchema = z.object({
  doc_id: z.string().min(3),
  title: z.string().min(5),
  source_type: SourceTypeSchema,
  year: z.number().int().min(1955).max(2015),
  era: EraSchema,
  topics: z.array(z.string().min(2)).min(1),
  source_origin: z.string().min(3),
  url: z.string().url().optional(),
  content: z.string().min(200),
});

export type CorpusDocument = z.infer<typeof CorpusDocumentSchema>;

export const CorpusDatasetSchema = z.array(CorpusDocumentSchema).min(1);

export const IndexedChunkSchema = z.object({
  chunk_id: z.string(),
  doc_id: z.string(),
  chunk_index: z.number().int().nonnegative(),
  title: z.string(),
  source_type: SourceTypeSchema,
  year: z.number().int(),
  era: EraSchema,
  topics: z.array(z.string()),
  source_origin: z.string(),
  url: z.string().optional(),
  text: z.string(),
  contextual_text: z.string(),
  tokens: z.array(z.string()),
  embedding: z.array(z.number()).optional(),
});

export type IndexedChunk = z.infer<typeof IndexedChunkSchema>;

export const HybridIndexSchema = z.object({
  version: z.string(),
  built_at: z.string(),
  embedding_model: z.string(),
  embedding_dim: z.number().int().nonnegative(),
  has_embeddings: z.boolean(),
  doc_count: z.number().int().nonnegative(),
  chunk_count: z.number().int().nonnegative(),
  avg_doc_length: z.number().nonnegative(),
  idf: z.record(z.string(), z.number()),
  chunks: z.array(IndexedChunkSchema),
});

export type HybridIndex = z.infer<typeof HybridIndexSchema>;
