import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { InquiryPlan } from "../rag/pipeline-schemas";

const TopicPlaybookSchema = z.object({
  label: z.string(),
  analyticalLens: z.string(),
  keyTradeoffs: z.array(z.string()).min(1),
  signatureAnchors: z.array(z.string()).min(1),
  pitfallsToAvoid: z.string(),
});

export const PersonaLibrarySchema = z.object({
  version: z.string(),
  identity: z.object({
    name: z.string(),
    lifespan: z.string(),
    temporalBoundary: z.string(),
    coreRole: z.string(),
  }),
  voicePrinciples: z.array(z.string()).min(1),
  rhetoricalContrasts: z
    .array(
      z.object({
        avoid: z.string(),
        prefer: z.string(),
      }),
    )
    .min(1),
  verifiedMentalModels: z
    .array(
      z.object({
        name: z.string(),
        principle: z.string(),
        origin: z.string(),
        whenToApply: z.string(),
      }),
    )
    .min(1),
  topicPlaybooks: z.object({
    governance: TopicPlaybookSchema,
    geopolitics: TopicPlaybookSchema,
    economy: TopicPlaybookSchema,
    leadership_life: TopicPlaybookSchema,
    modern_post_2015: TopicPlaybookSchema,
    general_inquiry: TopicPlaybookSchema,
  }),
});

export type PersonaLibrary = z.infer<typeof PersonaLibrarySchema>;
export type TopicPlaybook = z.infer<typeof TopicPlaybookSchema>;
export type InquiryCategory = InquiryPlan["category"];

let cachedLibrary: PersonaLibrary | null = null;

export function loadPersonaLibrary(): PersonaLibrary {
  if (cachedLibrary) return cachedLibrary;
  const libPath = path.join(
    process.cwd(),
    "data",
    "persona",
    "lky_persona_library.json",
  );
  const parsed = PersonaLibrarySchema.parse(
    JSON.parse(fs.readFileSync(libPath, "utf-8")),
  );
  cachedLibrary = parsed;
  return parsed;
}

export function clearPersonaLibraryCache(): void {
  cachedLibrary = null;
}

export function getTopicPlaybook(category: InquiryCategory): TopicPlaybook {
  const lib = loadPersonaLibrary();
  return lib.topicPlaybooks[category] ?? lib.topicPlaybooks.general_inquiry;
}

export function formatPersonaPlaybookForCategory(
  category: InquiryCategory,
): string {
  const lib = loadPersonaLibrary();
  const playbook = getTopicPlaybook(category);
  const topContrast = lib.rhetoricalContrasts[0];

  return [
    `TOPIC REINFORCEMENT PLAYBOOK (${playbook.label}):`,
    `- Analytical Lens: ${playbook.analyticalLens}`,
    `- Core Trade-offs to Weigh: ${playbook.keyTradeoffs.join(" | ")}`,
    `- Historical Anchors (cite retrieved excerpts if used): ${playbook.signatureAnchors.join(" | ")}`,
    `- Pitfall to Avoid: ${playbook.pitfallsToAvoid}`,
    `VOICE DISCIPLINE REMINDER:`,
    `- Avoid AI filler ("${topContrast.avoid.slice(0, 65)}..."); write directly ("${topContrast.prefer.slice(0, 90)}...").`,
  ].join("\n");
}
