import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { config as loadDotenv } from "dotenv";
import { CONFIG } from "../src/lib/config";
import { embedBatch, isGeminiConfigured } from "../src/lib/gemini";
import { chunkDocument } from "../src/lib/ingestion/chunker";
import {
  CorpusDatasetSchema,
  HybridIndexSchema,
  type IndexedChunk,
} from "../src/lib/ingestion/schema";
import { computeIdf, tokenize } from "../src/lib/rag/bm25";

// Prefer .env.local when run locally
loadDotenv({ path: path.join(process.cwd(), ".env.local") });

const CORPUS_PATH = path.join(process.cwd(), "data", "corpus", "lky_corpus.json");
const INDEX_DIR = path.join(process.cwd(), "data", "index");
const INDEX_PATH = path.join(INDEX_DIR, "index.json");

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const bm25Only = process.argv.includes("--bm25-only");

  console.log("Reading curated LKY corpus...");
  const rawJson = fs.readFileSync(CORPUS_PATH, "utf-8");
  const corpus = CorpusDatasetSchema.parse(JSON.parse(rawJson));
  console.log(`Validated ${corpus.length} documents.`);

  const rawChunks = corpus.flatMap((doc) => chunkDocument(doc));
  console.log(`Generated ${rawChunks.length} structure-aware chunks.`);

  const tokenLists = rawChunks.map((chunk) => tokenize(chunk.contextual_text));
  const { idf, avgDocLength } = computeIdf(tokenLists);

  let embeddings: number[][] | null = null;
  let hasEmbeddings = false;

  if (!bm25Only && isGeminiConfigured()) {
    console.log(
      `GEMINI_API_KEY detected. Generating ${CONFIG.embeddingDim}-dim embeddings via ${CONFIG.geminiEmbeddingModel}...`,
    );
    try {
      const vectors: number[][] = [];
      const batchSize = 16;
      for (let i = 0; i < rawChunks.length; i += batchSize) {
        const batch = rawChunks.slice(i, i + batchSize).map((c) => c.contextual_text);
        const batchVectors = await embedBatch(batch, "RETRIEVAL_DOCUMENT");
        vectors.push(...batchVectors);
        console.log(
          `  Embedded ${Math.min(i + batchSize, rawChunks.length)}/${rawChunks.length} chunks`,
        );
        if (i + batchSize < rawChunks.length) {
          await sleep(250);
        }
      }
      embeddings = vectors;
      hasEmbeddings = true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `Warning: Dense embedding generation failed (${msg}). Falling back gracefully to deterministic BM25 index (has_embeddings: false).`,
      );
      embeddings = null;
      hasEmbeddings = false;
    }
  } else if (bm25Only) {
    console.log("Running in --bm25-only mode. Skipping dense embeddings.");
  } else {
    console.log(
      "GEMINI_API_KEY is not set. Building deterministic BM25 index (has_embeddings: false).",
    );
    console.log(
      "Tip: Once you add GEMINI_API_KEY to .env.local, run `npm run build:index` to populate dense Gemini embeddings for full Hybrid Search.",
    );
  }

  const indexedChunks: IndexedChunk[] = rawChunks.map((chunk, idx) => ({
    ...chunk,
    tokens: tokenLists[idx],
    ...(embeddings ? { embedding: embeddings[idx] } : {}),
  }));

  const indexData = HybridIndexSchema.parse({
    version: "1.0.0",
    built_at: new Date().toISOString(),
    embedding_model: CONFIG.geminiEmbeddingModel,
    embedding_dim: hasEmbeddings ? CONFIG.embeddingDim : 0,
    has_embeddings: hasEmbeddings,
    doc_count: corpus.length,
    chunk_count: indexedChunks.length,
    avg_doc_length: Number(avgDocLength.toFixed(4)),
    idf,
    chunks: indexedChunks,
  });

  fs.mkdirSync(INDEX_DIR, { recursive: true });
  fs.writeFileSync(INDEX_PATH, JSON.stringify(indexData, null, 2), "utf-8");

  console.log(`Hybrid index written to ${INDEX_PATH}`);
  console.log(
    `Summary: ${indexData.doc_count} docs | ${indexData.chunk_count} chunks | dense_embeddings=${indexData.has_embeddings}`,
  );
}

main().catch((err) => {
  console.error("Failed to build index:", err);
  process.exit(1);
});
