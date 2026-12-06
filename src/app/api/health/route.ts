import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { isGeminiConfigured } from "@/lib/gemini";
import { getProviderStatus } from "@/lib/llm-factory";
import { getCorpusSummary } from "@/lib/rag/retriever";

export const dynamic = "force-dynamic";

export async function GET() {
  const providerStatus = getProviderStatus();
  const evalPath = path.join(process.cwd(), "eval", "results", "eval_report.json");
  const hasEvalReport = fs.existsSync(evalPath);

  try {
    const summary = getCorpusSummary();
    const retrievalMode =
      summary.hasEmbeddings && isGeminiConfigured() ? "hybrid" : "bm25";

    return NextResponse.json({
      status: "ok",
      provider: providerStatus.activeProvider,
      apiKeyConfigured: providerStatus.apiKeyConfigured,
      hasOpenRouterKey: providerStatus.hasOpenRouterKey,
      hasGeminiKey: providerStatus.hasGeminiKey,
      retrievalMode,
      docCount: summary.docCount,
      chunkCount: summary.chunkCount,
      hasEmbeddings: summary.hasEmbeddings,
      hasEvalReport,
      models: providerStatus.models,
    });
  } catch (error) {
    return NextResponse.json(
      {
        status: "degraded",
        provider: providerStatus.activeProvider,
        apiKeyConfigured: providerStatus.apiKeyConfigured,
        hasOpenRouterKey: providerStatus.hasOpenRouterKey,
        hasGeminiKey: providerStatus.hasGeminiKey,
        retrievalMode: "bm25",
        docCount: 0,
        chunkCount: 0,
        hasEmbeddings: false,
        hasEvalReport,
        models: providerStatus.models,
        error: error instanceof Error ? error.message : "Index unavailable",
      },
      { status: 500 },
    );
  }
}
