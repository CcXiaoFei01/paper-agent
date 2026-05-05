import { z } from "zod";

export const BRIEF_PROMPT_VERSION = "v9";

const warningFlagSchema = z.enum([
  "pdf_extraction_failed",
  "insufficient_evidence",
  "no_experiment_section",
  "no_method_section",
  "abstract_only",
  "low_text_quality",
  "missing_key_results",
  "no_datasets_found",
  "datasets_extraction_failed"
]);

const evidenceFieldSchema = z.enum([
  "research_problem",
  "method_gap",
  "core_innovations",
  "method_summary",
  "datasets_tasks",
  "key_results",
  "limitations",
  "worth_reading_reason"
]);

const evidenceSnippetSchema = z.object({
  field: evidenceFieldSchema,
  section: z.string().trim().min(1),
  quote: z.string().trim().min(20),
  source_type: z.enum(["pdf_text", "abstract"]),
  page_hint: z.number().int().nonnegative().optional(),
  confidence: z.enum(["high", "medium", "low"])
});

const generationNotesSchema = z.object({
  used_pdf_text: z.boolean(),
  used_abstract: z.boolean(),
  warning_flags: z.array(warningFlagSchema).default([])
});

const datasetsTasksSchema = z.object({
  items: z.array(z.string().trim().min(1)).default([]),
  status: z.enum(["found", "not_applicable", "extraction_failed"])
});

export const worthReadingDecisionSchema = z.object({
  worth_reading: z.enum(["yes", "no"]),
  worth_reading_confidence: z.enum(["high", "medium", "low"]),
  worth_reading_reason: z.string().trim().min(1)
});

function validateFullBriefEvidence(
  value: {
    evidence_snippets: Array<{
      field: string;
      source_type: "pdf_text" | "abstract";
    }>;
  },
  ctx: z.RefinementCtx
) {
  const uniqueFields = new Set(value.evidence_snippets.map((item) => item.field));
  const pdfEvidenceCount = value.evidence_snippets.filter(
    (item) => item.source_type === "pdf_text"
  ).length;
  const keyResultsPdfEvidence = value.evidence_snippets.some(
    (item) => item.field === "key_results" && item.source_type === "pdf_text"
  );

  if (uniqueFields.size < 2) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "full_brief must cover at least 2 distinct evidence fields",
      path: ["evidence_snippets"]
    });
  }

  if (pdfEvidenceCount < 1) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "full_brief must include at least 1 pdf_text evidence snippet",
      path: ["evidence_snippets"]
    });
  }

  if (!keyResultsPdfEvidence) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "full_brief requires pdf_text evidence for key_results",
      path: ["evidence_snippets"]
    });
  }
}

export const fullBriefDraftBaseSchema = z.object({
  mode: z.literal("full_brief"),
  language: z.literal("zh-CN"),
  paper_id: z.string().uuid(),
  title: z.string().trim().min(1),
  title_zh: z.string().trim().min(1),
  research_problem: z.string().trim().min(1),
  method_gap: z.string().trim().min(1),
  core_innovations: z.array(z.string().trim().min(1)).min(2).max(4),
  method_summary: z.string().trim().min(1),
  datasets_tasks: datasetsTasksSchema,
  key_results: z.array(z.string().trim().min(1)).min(1).max(4),
  limitations: z.array(z.string().trim().min(1)).max(4).default([]),
  one_sentence_takeaway: z.string().trim().min(1).max(120),
  evidence_snippets: z.array(evidenceSnippetSchema).min(2),
  generation_notes: generationNotesSchema
});

export const fullBriefDraftSchema = fullBriefDraftBaseSchema.superRefine(validateFullBriefEvidence);

export const fullBriefSchema = fullBriefDraftBaseSchema
  .extend(worthReadingDecisionSchema.shape)
  .superRefine(validateFullBriefEvidence);

export const degradedBriefSchema = z.object({
  mode: z.literal("degraded_brief"),
  language: z.literal("zh-CN"),
  paper_id: z.string().uuid(),
  title: z.string().trim().min(1),
  title_zh: z.string().trim().min(1),
  research_problem: z.string().trim().min(1).optional(),
  method_gap: z.string().trim().min(1).optional(),
  core_innovations: z.array(z.string().trim().min(1)).max(4).default([]),
  method_summary: z.string().trim().min(1).optional(),
  datasets_tasks: datasetsTasksSchema.default({ items: [], status: "extraction_failed" }),
  key_results: z.array(z.string().trim().min(1)).max(4).default([]),
  limitations: z.array(z.string().trim().min(1)).max(4).default([]),
  one_sentence_takeaway: z.string().trim().min(1).max(120).optional(),
  summary: z.string().trim().min(1),
  summary_source: z.enum(["abstract_translation", "abstract_rewrite"]),
  why_degraded: z.string().trim().min(1),
  known_limits: z.array(z.string().trim().min(1)).min(1),
  missing_capabilities: z
    .array(z.enum(["pdf_evidence", "experiment_evidence", "full_reading_judgement"]))
    .min(1),
  can_judge_worth_reading: z.literal(false),
  user_message: z.string().trim().min(1),
  generation_notes: generationNotesSchema
});

export const quickDegradedBriefSchema = degradedBriefSchema.extend({
  summary_source: z.literal("abstract_rewrite"),
  generation_notes: generationNotesSchema.extend({
    used_pdf_text: z.literal(false),
    used_abstract: z.literal(true)
  })
});

export const generatedBriefSchema = z.discriminatedUnion("mode", [
  fullBriefSchema,
  degradedBriefSchema
]);

export const modelGeneratedBriefSchema = z.discriminatedUnion("mode", [
  fullBriefDraftBaseSchema,
  degradedBriefSchema
]);

export type FullBrief = z.infer<typeof fullBriefSchema>;
export type FullBriefDraft = z.infer<typeof fullBriefDraftBaseSchema>;
export type DegradedBrief = z.infer<typeof degradedBriefSchema>;
export type QuickDegradedBrief = z.infer<typeof quickDegradedBriefSchema>;
export type GeneratedBrief = z.infer<typeof generatedBriefSchema>;
export type ModelGeneratedBrief = z.infer<typeof modelGeneratedBriefSchema>;
export type WarningFlag = z.infer<typeof warningFlagSchema>;
export type WorthReadingDecision = z.infer<typeof worthReadingDecisionSchema>;
