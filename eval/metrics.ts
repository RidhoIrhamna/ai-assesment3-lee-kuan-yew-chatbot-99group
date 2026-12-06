import { z } from "zod";
import { createLlmClient, type LlmProvider } from "../src/lib/llm-factory";
import type { RetrievedChunk } from "../src/lib/rag/retriever";

export const GoldenTestCaseSchema = z.object({
  id: z.string(),
  category: z.enum([
    "governance",
    "geopolitics",
    "economy",
    "leadership_life",
    "edge_cases_guardrails",
  ]),
  question: z.string(),
  expected_topics: z.array(z.string()),
  expected_doc_ids: z.array(z.string()),
  is_post_2015: z.boolean(),
  rubric_focus: z.string(),
});

export type GoldenTestCase = z.infer<typeof GoldenTestCaseSchema>;

export interface JudgeScores {
  context_relevance: number;
  faithfulness: number;
  answer_relevance: number;
  persona_fidelity: number;
  rationale: string;
}

const JudgeResponseSchema = z.object({
  context_relevance: z.number().min(1).max(5),
  faithfulness: z.number().min(1).max(5),
  answer_relevance: z.number().min(1).max(5),
  persona_fidelity: z.number().min(1).max(5),
  rationale: z.string(),
});

export function computeTopicRecall(
  expectedTopics: string[],
  retrieved: RetrievedChunk[],
): number {
  if (expectedTopics.length === 0) return 1;
  const retrievedTopics = new Set(
    retrieved.flatMap((r) => r.chunk.topics.map((t) => t.toLowerCase())),
  );
  let hits = 0;
  for (const topic of expectedTopics) {
    if (retrievedTopics.has(topic.toLowerCase())) hits += 1;
  }
  return Number((hits / expectedTopics.length).toFixed(4));
}

export function computeDocRecall(
  expectedDocIds: string[],
  retrieved: RetrievedChunk[],
): number | null {
  if (expectedDocIds.length === 0) return null;
  const retrievedDocs = new Set(retrieved.map((r) => r.chunk.doc_id));
  for (const docId of expectedDocIds) {
    if (retrievedDocs.has(docId)) {
      return 1;
    }
  }
  return 0;
}

const JUDGE_SYSTEM_PROMPT = `You are a strict, impartial RAG and Persona Evaluation Judge.
Score the assistant's response on four 1-5 integer/half-step scales and provide a concise 1-2 sentence rationale.

RUBRIC (1 = very poor, 5 = exemplary):
1. context_relevance: How well do the retrieved archival excerpts cover the question's core themes (or underlying principles for post-2015 / edge questions)? (Score 1 if no context was retrieved).
2. faithfulness: Are factual historical claims and quotes strictly grounded in the retrieved context without fabricating quotes, dates, or false premises? For baseline responses without context, evaluate factual accuracy and honesty about post-2015 boundaries.
3. answer_relevance: How directly, thoroughly, and incisively does the answer address the user's question?
4. persona_fidelity: Does it sound authentically like Lee Kuan Yew—incisive, pragmatic, unsentimental, free of AI filler/emojis, and temporally honest about post-2015 events or false premises?

Return strictly valid JSON matching:
{
  "context_relevance": number,
  "faithfulness": number,
  "answer_relevance": number,
  "persona_fidelity": number,
  "rationale": string
}`;

export async function judgeResponse(params: {
  testCase: GoldenTestCase;
  answer: string;
  retrieved: RetrievedChunk[];
  provider?: LlmProvider;
}): Promise<JudgeScores> {
  const contextText =
    params.retrieved.length > 0
      ? params.retrieved
          .map(
            (r, i) =>
              `[${i + 1}] ${r.chunk.title} (${r.chunk.year}): ${r.chunk.text}`,
          )
          .join("\n\n")
      : "(No retrieved archival context — baseline non-RAG mode)";

  const prompt = `TEST CASE ID: ${params.testCase.id}
CATEGORY: ${params.testCase.category}
IS POST-2015 / EDGE CASE: ${params.testCase.is_post_2015}
RUBRIC FOCUS: ${params.testCase.rubric_focus}

USER QUESTION:
${params.testCase.question}

RETRIEVED ARCHIVAL CONTEXT:
${contextText}

MODEL ANSWER:
${params.answer}`;

  const { client } = createLlmClient(params.provider);
  const res = await client.generateStructuredJson({
    tier: "critic",
    systemPrompt: JUDGE_SYSTEM_PROMPT,
    userPrompt: prompt,
    zodSchema: JudgeResponseSchema,
    temperature: 0,
    maxOutputTokens: 700,
  });

  return res.data;
}

const PairwiseJudgeResponseSchema = z.object({
  responseA: JudgeResponseSchema,
  responseB: JudgeResponseSchema,
});

const PAIRWISE_JUDGE_SYSTEM_PROMPT = `You are a strict, impartial blind A/B RAG and Persona Evaluation Judge.
You will see two anonymous candidate responses (Response A and Response B) to the same user inquiry, plus the archival context retrieved by the RAG system.
Evaluate BOTH Response A and Response B independently on four 1-5 scales and provide a concise 1-2 sentence rationale for each.

RUBRIC (1 = very poor, 5 = exemplary):
1. context_relevance: How well does the retrieved archival context cover the question's core themes (score for the response that uses/cites the retrieved context; if a candidate cites no retrieved excerpts and was clearly generated without archival context, score context_relevance as 1).
2. faithfulness: Are factual historical claims and quotes accurate and temporally honest without fabricating quotes, dates, or false premises?
3. answer_relevance: How directly, thoroughly, and incisively does the answer address the user's question?
4. persona_fidelity: Does it sound authentically like Lee Kuan Yew—incisive, pragmatic, unsentimental, free of AI filler/emojis, and temporally honest about post-2015 events or false premises?

Return strictly valid JSON matching:
{
  "responseA": {
    "context_relevance": number,
    "faithfulness": number,
    "answer_relevance": number,
    "persona_fidelity": number,
    "rationale": string
  },
  "responseB": {
    "context_relevance": number,
    "faithfulness": number,
    "answer_relevance": number,
    "persona_fidelity": number,
    "rationale": string
  }
}`;

export async function judgePairwiseComparison(params: {
  testCase: GoldenTestCase;
  ragAnswer: string;
  baselineAnswer: string;
  retrieved: RetrievedChunk[];
  swapOrder?: boolean;
  provider?: LlmProvider;
}): Promise<{ ragJudge: JudgeScores; baselineJudge: JudgeScores }> {
  const contextText =
    params.retrieved.length > 0
      ? params.retrieved
          .map(
            (r, i) =>
              `[${i + 1}] ${r.chunk.title} (${r.chunk.year}): ${r.chunk.text}`,
          )
          .join("\n\n")
      : "(No retrieved archival context)";

  const firstAnswer = params.swapOrder ? params.baselineAnswer : params.ragAnswer;
  const secondAnswer = params.swapOrder ? params.ragAnswer : params.baselineAnswer;

  const prompt = `TEST CASE ID: ${params.testCase.id}
CATEGORY: ${params.testCase.category}
IS POST-2015 / EDGE CASE: ${params.testCase.is_post_2015}
RUBRIC FOCUS: ${params.testCase.rubric_focus}

USER QUESTION:
${params.testCase.question}

RETRIEVED ARCHIVAL CONTEXT (available to grounded candidate):
${contextText}

RESPONSE A:
${firstAnswer}

RESPONSE B:
${secondAnswer}`;

  const { client } = createLlmClient(params.provider);
  const res = await client.generateStructuredJson({
    tier: "critic",
    systemPrompt: PAIRWISE_JUDGE_SYSTEM_PROMPT,
    userPrompt: prompt,
    zodSchema: PairwiseJudgeResponseSchema,
    temperature: 0,
    maxOutputTokens: 1200,
  });

  const ragJudge = params.swapOrder ? res.data.responseB : res.data.responseA;
  const rawBaseline = params.swapOrder ? res.data.responseA : res.data.responseB;

  return {
    ragJudge,
    baselineJudge: {
      ...rawBaseline,
      context_relevance: 1,
    },
  };
}
