import { NextResponse } from "next/server";
import { z } from "zod";
import { classifyGeminiError } from "@/lib/gemini";
import { createLlmClient, isAnyLlmConfigured } from "@/lib/llm-factory";
import { askLKY } from "@/lib/rag/engine";
import { runLkyPipeline } from "@/lib/rag/pipeline";
import type { PipelineEvent } from "@/lib/rag/pipeline-schemas";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ChatRequestSchema = z.object({
  question: z.string().trim().min(2, "Please enter a question.").max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      }),
    )
    .max(20)
    .optional(),
  provider: z.enum(["auto", "openrouter", "gemini"]).optional().default("auto"),
  enableCritic: z.boolean().optional().default(true),
  stream: z.boolean().optional().default(true),
});

function encodeSse(event: PipelineEvent): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
}

export async function POST(req: Request) {
  if (!isAnyLlmConfigured()) {
    return NextResponse.json(
      {
        error: "API_KEY_MISSING",
        message:
          "Neither OPENROUTER_API_KEY nor GEMINI_API_KEY is configured. Add one in .env.local (local) or Netlify environment variables to start chatting.",
      },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const parsed = ChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid request payload.",
      },
      { status: 400 },
    );
  }

  const { question, history, provider: preferredProvider, enableCritic, stream } =
    parsed.data;

  // Non-streaming JSON mode for simple API callers
  if (!stream) {
    try {
      const result = await askLKY({
        question,
        history,
        provider: preferredProvider,
        enableCritic,
      });
      return NextResponse.json(result);
    } catch (error) {
      const classified = classifyGeminiError(error);
      return NextResponse.json(
        { error: classified.code, message: classified.message },
        { status: 500 },
      );
    }
  }

  // Live SSE streaming mode (mirrors Section 2)
  const encoder = new TextEncoder();
  const sseStream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: PipelineEvent) => {
        controller.enqueue(encodeSse(event));
      };

      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          clearInterval(heartbeat);
        }
      }, 6000);

      try {
        const { provider, client } = createLlmClient(preferredProvider);
        await runLkyPipeline(
          { question, history },
          client,
          provider,
          send,
          { enableCritic },
        );
      } catch (err) {
        const classified = classifyGeminiError(err);
        send({
          type: "pipeline:error",
          code: classified.code,
          message: classified.message,
        });
      } finally {
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      }
    },
  });

  const failoverEnabled =
    Boolean(process.env.OPENROUTER_API_KEY?.trim()) &&
    Boolean(process.env.GEMINI_API_KEY?.trim());

  return new Response(sseStream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "X-LLM-Failover": failoverEnabled ? "enabled" : "disabled",
    },
  });
}
