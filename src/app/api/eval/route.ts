import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const evalPath = path.join(process.cwd(), "eval", "results", "eval_report.json");
  if (!fs.existsSync(evalPath)) {
    return NextResponse.json({
      available: false,
      message:
        "No evaluation report generated yet. Run `npm run eval` (with GEMINI_API_KEY) or `npx tsx eval/run-eval.ts --retrieval-only`.",
    });
  }

  try {
    const data = JSON.parse(fs.readFileSync(evalPath, "utf-8"));
    return NextResponse.json({
      available: true,
      report: data,
    });
  } catch (error) {
    return NextResponse.json(
      {
        available: false,
        message:
          error instanceof Error
            ? error.message
            : "Failed to parse evaluation report.",
      },
      { status: 500 },
    );
  }
}
