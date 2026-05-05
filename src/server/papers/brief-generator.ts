import { getLlmConfig } from "@/server/llm/config";
import { createJsonChatCompletion } from "@/server/llm/openai-compatible";

import {
  BRIEF_PROMPT_VERSION,
  degradedBriefSchema,
  modelGeneratedBriefSchema,
  quickDegradedBriefSchema,
  type FullBriefDraft,
  type ModelGeneratedBrief,
  type QuickDegradedBrief,
  type WorthReadingDecision,
  worthReadingDecisionSchema
} from "./brief-schema";
import { extractEvidenceCandidates, summarizeEvidenceCoverage } from "./evidence";
import type { BriefGenerationJob } from "./types";

const MAX_MAIN_PROMPT_CHARS = 18000;
const MIN_PDF_CONTEXT_CHARS = 2500;
const MAX_PDF_CONTEXT_CHARS = 7000;
const MAX_ABSTRACT_CONTEXT_CHARS = 2200;
const MAX_EVIDENCE_QUOTE_CHARS = 160;
const SECTION_WINDOW_CHARS = 1800;
const SECTION_KEYWORDS = [
  "introduction",
  "method",
  "approach",
  "experiment",
  "evaluation",
  "result",
  "discussion",
  "conclusion",
  "limitation"
];

const ALLOWED_WARNING_FLAGS = new Set([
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

function asWarningFlags(value: unknown) {
  return asStringArray(value).filter((item) => ALLOWED_WARNING_FLAGS.has(item));
}

function normalizeEvidenceSnippets(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const normalized = { ...item };

      if (normalized.page_hint === null) {
        delete normalized.page_hint;
      }

      return normalized;
    });
}

function cleanModelJson(rawText: string) {
  const trimmed = rawText.trim();

  if (trimmed.startsWith("```")) {
    return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  }

  return trimmed;
}

function asStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
}

function truncateText(input: string, maxChars: number) {
  const normalized = input.replace(/\s+/g, " ").trim();

  if (normalized.length <= maxChars) {
    return normalized;
  }

  return `${normalized.slice(0, maxChars)}...`;
}

function shrinkTextToBudget(input: string, targetChars: number) {
  if (input.length <= targetChars) {
    return input;
  }

  if (targetChars <= MIN_PDF_CONTEXT_CHARS) {
    return truncateText(input, MIN_PDF_CONTEXT_CHARS);
  }

  const headChars = Math.floor(targetChars * 0.65);
  const tailChars = Math.max(0, targetChars - headChars - 40);

  return `${input.slice(0, headChars)}\n\n...[PDF context trimmed for model limit]...\n\n${input.slice(-tailChars)}`;
}

function compactEvidenceCandidates<T extends { quote: string }>(items: T[]) {
  return items.map((item) => ({
    ...item,
    quote: truncateText(item.quote, MAX_EVIDENCE_QUOTE_CHARS)
  }));
}

function normalizeModelOutput(input: unknown) {
  if (!input || typeof input !== "object") {
    return input;
  }

  const record = { ...(input as Record<string, unknown>) };

  if (
    (typeof record.title_zh !== "string" || record.title_zh.trim().length === 0) &&
    typeof record.title === "string" &&
    record.title.trim().length > 0
  ) {
    record.title_zh = record.title;
  }

  if (record.mode === "degraded_brief") {
    const generationNotes =
      record.generation_notes && typeof record.generation_notes === "object"
        ? { ...(record.generation_notes as Record<string, unknown>) }
        : {};

    generationNotes.used_pdf_text =
      typeof generationNotes.used_pdf_text === "boolean" ? generationNotes.used_pdf_text : false;
    generationNotes.used_abstract =
      typeof generationNotes.used_abstract === "boolean" ? generationNotes.used_abstract : true;
    generationNotes.warning_flags = asWarningFlags(generationNotes.warning_flags);

    record.core_innovations = asStringArray(record.core_innovations);
    record.key_results = asStringArray(record.key_results);
    record.limitations = asStringArray(record.limitations);
    record.known_limits =
      asStringArray(record.known_limits).length > 0
        ? asStringArray(record.known_limits)
        : ["Insufficient PDF evidence; current result should be treated as a low-confidence brief."];
    record.missing_capabilities =
      asStringArray(record.missing_capabilities).length > 0
        ? asStringArray(record.missing_capabilities)
        : ["pdf_evidence", "experiment_evidence", "full_reading_judgement"];
    record.summary_source =
      record.summary_source === "abstract_translation" || record.summary_source === "abstract_rewrite"
        ? record.summary_source
        : "abstract_rewrite";
    record.why_degraded =
      typeof record.why_degraded === "string" && record.why_degraded.trim().length > 0
        ? record.why_degraded
        : "当前证据覆盖不足，系统已自动降级为低置信度速览。";
    record.user_message =
      typeof record.user_message === "string" && record.user_message.trim().length > 0
        ? record.user_message
        : "当前正文证据不足，已为你生成低置信度速览，可先用来做初筛参考。";
    record.datasets_tasks =
      record.datasets_tasks && typeof record.datasets_tasks === "object"
        ? record.datasets_tasks
        : { items: [], status: "extraction_failed" };
    record.generation_notes = generationNotes;
  }

  if (record.mode === "full_brief") {
    const generationNotes =
      record.generation_notes && typeof record.generation_notes === "object"
        ? { ...(record.generation_notes as Record<string, unknown>) }
        : {};

    generationNotes.used_pdf_text =
      typeof generationNotes.used_pdf_text === "boolean" ? generationNotes.used_pdf_text : false;
    generationNotes.used_abstract =
      typeof generationNotes.used_abstract === "boolean" ? generationNotes.used_abstract : true;
    generationNotes.warning_flags = asWarningFlags(generationNotes.warning_flags);

    record.core_innovations = asStringArray(record.core_innovations);
    record.key_results = asStringArray(record.key_results);
    record.limitations = asStringArray(record.limitations);
    record.evidence_snippets = normalizeEvidenceSnippets(record.evidence_snippets);
    record.datasets_tasks =
      record.datasets_tasks && typeof record.datasets_tasks === "object"
        ? record.datasets_tasks
        : { items: [], status: "extraction_failed" };
    record.generation_notes = generationNotes;
  }

  return record;
}

function extractRelevantPdfContext(input: string) {
  const text = input.trim();

  if (text.length <= MAX_PDF_CONTEXT_CHARS) {
    return text;
  }

  const lower = text.toLowerCase();
  const segments: string[] = [];
  const seenStarts = new Set<number>();

  for (const keyword of SECTION_KEYWORDS) {
    const index = lower.indexOf(keyword);

    if (index < 0) {
      continue;
    }

    const start = Math.max(0, index - 500);

    if (seenStarts.has(start)) {
      continue;
    }

    seenStarts.add(start);
    segments.push(text.slice(start, start + SECTION_WINDOW_CHARS));
  }

  if (segments.length === 0) {
    const headChars = Math.floor(MAX_PDF_CONTEXT_CHARS * 0.65);
    const tailChars = MAX_PDF_CONTEXT_CHARS - headChars;

    return `${text.slice(0, headChars)}\n\n${text.slice(-tailChars)}`;
  }

  return segments.join("\n\n---\n\n").slice(0, MAX_PDF_CONTEXT_CHARS);
}

function buildGenerationContext(job: BriefGenerationJob) {
  const abstractSource = job.sources.find((source) => source.sourceType === "abstract");
  const pdfSource = job.sources.find((source) => source.sourceType === "pdf_text");
  const pdfText =
    pdfSource?.extractionStatus === "completed" && pdfSource.normalizedContent
      ? extractRelevantPdfContext(pdfSource.normalizedContent)
      : null;
  const abstractText = truncateText(
    job.paper.abstract ?? abstractSource?.normalizedContent ?? "",
    MAX_ABSTRACT_CONTEXT_CHARS
  );
  const evidenceCandidates = extractEvidenceCandidates({
    pdfText,
    abstractText,
    limitPerField: 2
  });
  const evidenceCoverage = summarizeEvidenceCoverage(evidenceCandidates);

  return {
    pdfSource,
    pdfText,
    abstractText,
    evidenceCandidates: compactEvidenceCandidates(evidenceCandidates),
    evidenceCoverage
  };
}

function fitMainPromptToModelLimit(
  buildPrompt: (pdfText: string | null) => string,
  pdfText: string | null
) {
  let fittedPdfText = pdfText;
  let prompt = buildPrompt(fittedPdfText);

  while (
    prompt.length > MAX_MAIN_PROMPT_CHARS &&
    fittedPdfText &&
    fittedPdfText.length > MIN_PDF_CONTEXT_CHARS
  ) {
    const overflow = prompt.length - MAX_MAIN_PROMPT_CHARS;
    const nextTarget = Math.max(MIN_PDF_CONTEXT_CHARS, fittedPdfText.length - overflow - 1000);

    fittedPdfText = shrinkTextToBudget(fittedPdfText, nextTarget);
    prompt = buildPrompt(fittedPdfText);
  }

  return prompt;
}

function buildMainSystemPrompt() {
  return [
    "You generate structured paper briefs for a research dashboard.",
    "Return valid JSON only. Do not wrap the answer in markdown fences.",
    "The brief should help a student quickly understand what the paper studies, how the method works, what results matter, and whether the evidence is strong enough for deeper reading.",
    "Prefer concrete claims grounded in the provided PDF excerpt and evidence candidates. Use abstract text only as support or fallback.",
    "If the evidence is not strong enough for a reliable full brief, output degraded_brief and clearly explain the limitations."
  ].join("\n");
}

function buildMainTaskPrompt(job: BriefGenerationJob) {
  const context = buildGenerationContext(job);

  const buildPrompt = (pdfTextExcerpt: string | null) => {
    const inputPackage = {
      paper: {
        paper_id: job.paper.id,
        title: job.paper.title,
        authors: job.paper.authors,
        published_at: job.paper.publishedAt,
        source: job.paper.source,
        source_paper_id: job.paper.sourcePaperId,
        source_url: job.paper.sourceUrl,
        pdf_url: job.paper.pdfUrl,
        primary_category: job.paper.primaryCategory,
        direction_tags: job.paper.directionTags
      },
      source_status: {
        abstract_available: Boolean(context.abstractText),
        pdf_text_available: Boolean(context.pdfText),
        pdf_extraction_status: context.pdfSource?.extractionStatus ?? "missing",
        pdf_error_message: context.pdfSource?.errorMessage ?? null
      },
      evidence_coverage: context.evidenceCoverage,
      evidence_candidates: context.evidenceCandidates,
      abstract_text: context.abstractText || null,
      pdf_text_excerpt: pdfTextExcerpt
    };

    return [
      "Write the brief in Chinese and output JSON only.",
      "Choose mode = full_brief when evidence is sufficient; otherwise choose mode = degraded_brief.",
      "Important field requirements:",
      "- title_zh: natural Chinese title.",
      "- research_problem: 2 to 4 Chinese sentences describing the concrete research question.",
      "- method_gap: 2 to 4 Chinese sentences describing what prior methods are missing or doing poorly.",
      "- core_innovations: 2 to 4 concise items, each one a concrete contribution.",
      "- method_summary: write 2 to 4 Chinese sentences. Briefly explain the main method idea and key mechanism in a compact, readable way. Avoid overly long展开、堆叠细节 or generic praise.",
      "- datasets_tasks: fill items with datasets, benchmarks, or tasks when clearly identifiable; otherwise set status accordingly.",
      "- key_results: 1 to 4 concise result bullets. Prefer concrete findings with comparisons, gains, or strong experiment takeaways.",
      "- limitations: up to 4 concise items about clear limits, missing evidence, or conditions.",
      "- one_sentence_takeaway: one short Chinese sentence capturing the main decision value of the paper.",
      "- evidence_snippets: for full_brief only, provide at least 2 snippets; at least 1 must come from pdf_text; key_results must have pdf_text evidence.",
      "Do not include worth_reading fields in this step.",
      "Use degraded_brief when PDF evidence is weak or key sections are missing. Be explicit about limits and missing capabilities.",
      "full_brief schema:",
      JSON.stringify(
        {
          mode: "full_brief",
          language: "zh-CN",
          paper_id: job.paper.id,
          title: job.paper.title,
          title_zh: "string",
          research_problem: "string",
          method_gap: "string",
          core_innovations: ["string"],
          method_summary: "string",
          datasets_tasks: {
            items: ["string"],
            status: "found"
          },
          key_results: ["string"],
          limitations: ["string"],
          one_sentence_takeaway: "string",
          evidence_snippets: [
            {
              field: "key_results",
              section: "Experiments",
              quote: "string",
              source_type: "pdf_text",
              page_hint: 5,
              confidence: "high"
            }
          ],
          generation_notes: {
            used_pdf_text: true,
            used_abstract: true,
            warning_flags: []
          }
        },
        null,
        2
      ),
      "degraded_brief schema:",
      JSON.stringify(
        {
          mode: "degraded_brief",
          language: "zh-CN",
          paper_id: job.paper.id,
          title: job.paper.title,
          title_zh: "string",
          research_problem: "string",
          method_gap: "string",
          core_innovations: ["string"],
          method_summary: "string",
          datasets_tasks: {
            items: ["string"],
            status: "extraction_failed"
          },
          key_results: ["string"],
          limitations: ["string"],
          one_sentence_takeaway: "string",
          summary: "string",
          summary_source: "abstract_rewrite",
          why_degraded: "string",
          known_limits: ["string"],
          missing_capabilities: ["pdf_evidence", "experiment_evidence", "full_reading_judgement"],
          can_judge_worth_reading: false,
          user_message: "当前正文证据不足，已生成低置信度速览，可先用于初筛。",
          generation_notes: {
            used_pdf_text: false,
            used_abstract: true,
            warning_flags: ["abstract_only"]
          }
        },
        null,
        2
      ),
      "Input package:",
      JSON.stringify(inputPackage, null, 2)
    ].join("\n\n");
  };

  return fitMainPromptToModelLimit(buildPrompt, context.pdfText);
}

function buildWorthReadingSystemPrompt() {
  return [
    "You judge whether a paper is worth deeper reading for a student using the existing brief draft and supporting evidence.",
    "Return valid JSON only.",
    "Be conservative and evidence-aware. This is a quick screening decision, not a final verdict.",
    "Only output yes or no. Do not output maybe.",
    "Confidence must be high, medium, or low, and the reason must be a practical reading recommendation written in Chinese."
  ].join("\n");
}

function buildQuickBriefSystemPrompt() {
  return [
    "You generate a fast, abstract-based paper brief for a research dashboard.",
    "Return valid JSON only. Do not wrap the answer in markdown fences.",
    "This is a quick first-look brief shown before the full PDF-based brief is ready.",
    "Only use the provided abstract and metadata. Do not pretend to have read the full paper PDF.",
    "Output degraded_brief and clearly state that this is a fast abstract-based preview."
  ].join("\n");
}

function buildQuickBriefPrompt(job: BriefGenerationJob) {
  const abstractSource = job.sources.find((source) => source.sourceType === "abstract");
  const abstractText = truncateText(
    job.paper.abstract ?? abstractSource?.normalizedContent ?? "",
    MAX_ABSTRACT_CONTEXT_CHARS
  );

  return [
    "Write the quick brief in Chinese and output JSON only.",
    "This quick brief must stay compact and scannable.",
    "Requirements:",
    "- mode must be degraded_brief.",
    "- title_zh: natural Chinese title.",
    "- research_problem: 1 to 2 concise Chinese sentences.",
    "- method_gap: 1 to 2 concise Chinese sentences.",
    "- core_innovations: 1 to 3 short items.",
    "- method_summary: 1 to 2 concise Chinese sentences.",
    "- key_results: 1 to 2 short items. If the abstract does not give enough result detail, keep them conservative.",
    "- limitations: 1 to 3 short items, explicitly mentioning that this version is abstract-based.",
    "- one_sentence_takeaway: one short Chinese sentence for quick screening.",
    "- summary: 2 to 3 Chinese sentences summarizing the paper for first-pass reading.",
    "- why_degraded and user_message must clearly state that the full PDF-based brief is still being prepared.",
    "- warning_flags should include abstract_only.",
    "Schema:",
    JSON.stringify(
      {
        mode: "degraded_brief",
        language: "zh-CN",
        paper_id: job.paper.id,
        title: job.paper.title,
        title_zh: "string",
        research_problem: "string",
        method_gap: "string",
        core_innovations: ["string"],
        method_summary: "string",
        datasets_tasks: {
          items: [],
          status: "extraction_failed"
        },
        key_results: ["string"],
        limitations: ["string"],
        one_sentence_takeaway: "string",
        summary: "string",
        summary_source: "abstract_rewrite",
        why_degraded: "string",
        known_limits: ["string"],
        missing_capabilities: ["pdf_evidence", "experiment_evidence", "full_reading_judgement"],
        can_judge_worth_reading: false,
        user_message: "string",
        generation_notes: {
          used_pdf_text: false,
          used_abstract: true,
          warning_flags: ["abstract_only"]
        }
      },
      null,
      2
    ),
    "Input package:",
    JSON.stringify(
      {
        paper: {
          paper_id: job.paper.id,
          title: job.paper.title,
          authors: job.paper.authors,
          primary_category: job.paper.primaryCategory,
          direction_tags: job.paper.directionTags
        },
        abstract_text: abstractText || null
      },
      null,
      2
    )
  ].join("\n\n");
}

function buildWorthReadingPrompt(job: BriefGenerationJob, brief: FullBriefDraft) {
  const context = buildGenerationContext(job);

  const inputPackage = {
    paper: {
      paper_id: job.paper.id,
      title: job.paper.title,
      primary_category: job.paper.primaryCategory,
      direction_tags: job.paper.directionTags
    },
    brief_draft: {
      research_problem: brief.research_problem,
      method_gap: brief.method_gap,
      core_innovations: brief.core_innovations,
      method_summary: brief.method_summary,
      datasets_tasks: brief.datasets_tasks,
      key_results: brief.key_results,
      limitations: brief.limitations,
      one_sentence_takeaway: brief.one_sentence_takeaway
    },
    supporting_evidence: context.evidenceCandidates.filter(
      (item) =>
        item.field === "key_results" ||
        item.field === "limitations" ||
        item.field === "core_innovations" ||
        item.field === "worth_reading_reason"
    ),
    abstract_text: context.abstractText || null
  };

  return [
    "Decide whether this paper is worth deeper reading for a student right now.",
    "Decision rules:",
    "- Output yes when the brief already shows a reasonably clear problem, method signal, and result signal, even if the final conclusion is still tentative.",
    "- Output no when the current evidence is too weak, too incomplete, or too vague to justify more reading time right now.",
    "- Use low confidence whenever the judgement leans heavily on abstract text or weak evidence.",
    "- The reason should be short, practical, and written in Chinese. Explain what the student can do next.",
    "Schema:",
    JSON.stringify(
      {
        worth_reading: "yes",
        worth_reading_confidence: "medium",
        worth_reading_reason: "string"
      },
      null,
      2
    ),
    "Input package:",
    JSON.stringify(inputPackage, null, 2)
  ].join("\n\n");
}

function parseGeneratedBrief(rawContent: string): ModelGeneratedBrief {
  const normalized = cleanModelJson(rawContent);
  let parsed: unknown;

  try {
    parsed = JSON.parse(normalized) as unknown;
  } catch {
    throw new Error("LLM response is not valid JSON");
  }

  return modelGeneratedBriefSchema.parse(normalizeModelOutput(parsed));
}

function parseWorthReadingDecision(rawContent: string): WorthReadingDecision {
  const normalized = cleanModelJson(rawContent);
  let parsed: unknown;

  try {
    parsed = JSON.parse(normalized) as unknown;
  } catch {
    throw new Error("LLM response is not valid JSON");
  }

  return worthReadingDecisionSchema.parse(parsed);
}

function parseQuickBrief(rawContent: string): QuickDegradedBrief {
  const normalized = cleanModelJson(rawContent);
  let parsed: unknown;

  try {
    parsed = JSON.parse(normalized) as unknown;
  } catch {
    throw new Error("LLM response is not valid JSON");
  }

  const normalizedOutput = normalizeModelOutput(parsed);
  const degraded = degradedBriefSchema.parse(normalizedOutput);

  return quickDegradedBriefSchema.parse({
    ...degraded,
    mode: "degraded_brief",
    summary_source: "abstract_rewrite",
    generation_notes: {
      ...degraded.generation_notes,
      used_pdf_text: false,
      used_abstract: true,
      warning_flags: Array.from(new Set(["abstract_only", ...degraded.generation_notes.warning_flags]))
    }
  });
}

export async function generateStructuredBrief(job: BriefGenerationJob) {
  const config = getLlmConfig();

  const completion = await createJsonChatCompletion({
    config,
    messages: [
      {
        role: "system",
        content: buildMainSystemPrompt()
      },
      {
        role: "user",
        content: buildMainTaskPrompt(job)
      }
    ]
  });

  const brief = parseGeneratedBrief(completion.content);

  if (brief.paper_id !== job.paperId) {
    throw new Error("Generated brief paper_id does not match requested paper");
  }

  return {
    brief,
    provider: config.provider,
    model: config.model,
    promptVersion: BRIEF_PROMPT_VERSION
  };
}

export async function generateQuickBrief(job: BriefGenerationJob) {
  const config = getLlmConfig();

  const completion = await createJsonChatCompletion({
    config,
    messages: [
      {
        role: "system",
        content: buildQuickBriefSystemPrompt()
      },
      {
        role: "user",
        content: buildQuickBriefPrompt(job)
      }
    ]
  });

  const brief = parseQuickBrief(completion.content);

  if (brief.paper_id !== job.paperId) {
    throw new Error("Generated quick brief paper_id does not match requested paper");
  }

  return {
    brief,
    provider: config.provider,
    model: config.model,
    promptVersion: `${BRIEF_PROMPT_VERSION}-quick`
  };
}

export async function generateWorthReadingDecision(job: BriefGenerationJob, brief: FullBriefDraft) {
  const config = getLlmConfig();

  const completion = await createJsonChatCompletion({
    config,
    messages: [
      {
        role: "system",
        content: buildWorthReadingSystemPrompt()
      },
      {
        role: "user",
        content: buildWorthReadingPrompt(job, brief)
      }
    ]
  });

  return {
    decision: parseWorthReadingDecision(completion.content),
    provider: config.provider,
    model: config.model,
    promptVersion: BRIEF_PROMPT_VERSION
  };
}
