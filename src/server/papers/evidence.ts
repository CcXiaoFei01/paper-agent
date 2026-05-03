type EvidenceField =
  | "research_problem"
  | "method_gap"
  | "core_innovations"
  | "method_summary"
  | "datasets_tasks"
  | "key_results"
  | "limitations"
  | "worth_reading_reason";

export type EvidenceCandidate = {
  field: EvidenceField;
  section: string;
  quote: string;
  sourceType: "pdf_text" | "abstract";
  confidence: "high" | "medium" | "low";
};

const FIELD_KEYWORDS: Record<EvidenceField, string[]> = {
  research_problem: [
    "we address",
    "we study",
    "we investigate",
    "challenge",
    "problem",
    "goal",
    "task",
    "aim"
  ],
  method_gap: [
    "existing",
    "prior",
    "previous",
    "however",
    "limited",
    "challenge",
    "fails",
    "insufficient"
  ],
  core_innovations: [
    "we propose",
    "we introduce",
    "novel",
    "our framework",
    "our method",
    "our approach",
    "module",
    "architecture"
  ],
  method_summary: [
    "framework",
    "approach",
    "method",
    "pipeline",
    "architecture",
    "consists of",
    "uses",
    "predicts"
  ],
  datasets_tasks: [
    "dataset",
    "datasets",
    "benchmark",
    "benchmarks",
    "task",
    "tasks",
    "evaluation"
  ],
  key_results: [
    "experiment",
    "experiments",
    "results",
    "outperform",
    "improve",
    "improvement",
    "sota",
    "accuracy",
    "f1",
    "bleu",
    "mse",
    "%"
  ],
  limitations: [
    "limitation",
    "limitations",
    "future work",
    "fails",
    "failure",
    "restricted",
    "constraint",
    "trade-off"
  ],
  worth_reading_reason: [
    "outperform",
    "improve",
    "better",
    "stable",
    "effective",
    "coherent",
    "strong",
    "results"
  ]
};

const SECTION_LABELS: Array<{ label: string; patterns: string[] }> = [
  { label: "Introduction", patterns: ["introduction", "background"] },
  { label: "Method", patterns: ["method", "approach", "framework", "model"] },
  { label: "Experiments", patterns: ["experiment", "evaluation", "results"] },
  { label: "Limitations", patterns: ["limitation", "discussion"] },
  { label: "Conclusion", patterns: ["conclusion"] }
];

function normalizeWhitespace(input: string) {
  return input.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

function isHeadingLike(paragraph: string) {
  const trimmed = paragraph.trim();

  if (!trimmed || trimmed.length > 80 || trimmed.includes(".")) {
    return false;
  }

  return /^[\d.\sA-Za-z-]+$/.test(trimmed);
}

function inferSection(paragraph: string, currentSection: string) {
  const lower = paragraph.toLowerCase();

  for (const section of SECTION_LABELS) {
    if (section.patterns.some((pattern) => lower.includes(pattern))) {
      return section.label;
    }
  }

  return currentSection;
}

function splitParagraphsWithSections(text: string) {
  const paragraphs = normalizeWhitespace(text).split("\n\n").map((item) => item.trim()).filter(Boolean);
  const result: Array<{ text: string; section: string }> = [];
  let currentSection = "Body";

  for (const paragraph of paragraphs) {
    if (isHeadingLike(paragraph)) {
      currentSection = inferSection(paragraph, currentSection);
      continue;
    }

    currentSection = inferSection(paragraph, currentSection);
    result.push({
      text: paragraph,
      section: currentSection
    });
  }

  return result;
}

function scoreParagraph(field: EvidenceField, paragraph: string, section: string) {
  const lower = paragraph.toLowerCase();
  let score = 0;

  for (const keyword of FIELD_KEYWORDS[field]) {
    if (lower.includes(keyword)) {
      score += 2;
    }
  }

  if (field === "key_results" || field === "worth_reading_reason") {
    if (section === "Experiments") {
      score += 3;
    }
  }

  if (field === "research_problem" || field === "method_gap") {
    if (section === "Introduction") {
      score += 2;
    }
  }

  if (field === "core_innovations" || field === "method_summary") {
    if (section === "Method") {
      score += 2;
    }
  }

  if (field === "limitations" && section === "Limitations") {
    score += 3;
  }

  if (/\d/.test(paragraph) && (field === "key_results" || field === "worth_reading_reason")) {
    score += 2;
  }

  return score;
}

function toConfidence(score: number): "high" | "medium" | "low" {
  if (score >= 8) {
    return "high";
  }

  if (score >= 4) {
    return "medium";
  }

  return "low";
}

function trimQuote(input: string) {
  const normalized = input.replace(/\s+/g, " ").trim();
  return normalized.length > 320 ? `${normalized.slice(0, 317)}...` : normalized;
}

export function extractEvidenceCandidates(input: {
  pdfText: string | null;
  abstractText: string | null;
  limitPerField?: number;
}) {
  const limitPerField = input.limitPerField ?? 2;
  const candidates: EvidenceCandidate[] = [];
  const pdfParagraphs = input.pdfText ? splitParagraphsWithSections(input.pdfText) : [];

  for (const field of Object.keys(FIELD_KEYWORDS) as EvidenceField[]) {
    const scored = pdfParagraphs
      .map((paragraph) => ({
        section: paragraph.section,
        quote: trimQuote(paragraph.text),
        score: scoreParagraph(field, paragraph.text, paragraph.section)
      }))
      .filter((item) => item.score >= 3 && item.quote.length >= 40)
      .sort((left, right) => right.score - left.score)
      .slice(0, limitPerField);

    for (const item of scored) {
      candidates.push({
        field,
        section: item.section,
        quote: item.quote,
        sourceType: "pdf_text",
        confidence: toConfidence(item.score)
      });
    }
  }

  const abstractText = input.abstractText?.trim();

  if (abstractText) {
    for (const field of ["research_problem", "method_gap", "core_innovations", "method_summary"] as const) {
      candidates.push({
        field,
        section: "Abstract",
        quote: trimQuote(abstractText),
        sourceType: "abstract",
        confidence: "medium"
      });
    }
  }

  return candidates.slice(0, 16);
}

export function summarizeEvidenceCoverage(candidates: EvidenceCandidate[]) {
  const pdfFields = new Set(
    candidates
      .filter((candidate) => candidate.sourceType === "pdf_text")
      .map((candidate) => candidate.field)
  );

  return {
    pdfFieldCount: pdfFields.size,
    hasPdfKeyResults: pdfFields.has("key_results"),
    hasPdfWorthReadingReason: pdfFields.has("worth_reading_reason"),
    suggestedMode:
      pdfFields.size >= 2 && pdfFields.has("key_results")
        ? "full_brief_possible"
        : "degraded_brief_preferred"
  };
}
