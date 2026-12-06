import { NextResponse } from "next/server";
import { loadPersonaLibrary } from "@/lib/prompts/persona-library";
import { getCorpusSummary, listCorpusDocuments } from "@/lib/rag/retriever";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const summary = getCorpusSummary();
    const personaLibrary = loadPersonaLibrary();
    const documents = listCorpusDocuments().map((doc) => ({
      doc_id: doc.doc_id,
      title: doc.title,
      source_type: doc.source_type,
      year: doc.year,
      era: doc.era,
      topics: doc.topics,
      source_origin: doc.source_origin,
      url: doc.url,
      content: doc.content,
    }));

    return NextResponse.json({ summary, documents, personaLibrary });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load corpus.",
      },
      { status: 500 },
    );
  }
}
