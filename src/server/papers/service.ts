import { ZodError } from "zod";

import { isLlmConfigured } from "@/server/llm/config";

import { fetchArxivPaperById, fetchLatestArxivPapers, normalizeArxivInput } from "./arxiv";
import { generateQuickBrief, generateStructuredBrief, generateWorthReadingDecision } from "./brief-generator";
import {
  BRIEF_PROMPT_VERSION,
  fullBriefDraftSchema,
  fullBriefSchema,
  type FullBriefDraft,
  type WarningFlag
} from "./brief-schema";
import { computeHotScore } from "./hot-score";
import { inferDirectionTags } from "./direction-tags";
import { createSourceSnapshotHash, downloadPdf, extractPdfText } from "./pdf";
import {
  enqueuePendingBrief,
  findPaperByArxivIdentifier,
  getBriefGenerationJob,
  getBriefPreparationCandidateByPaperId,
  getLatestBriefRow,
  getPaperDetail,
  getPaperSourceByType,
  getPapersByIdentifiers,
  getRecommendations,
  listBriefPreparationCandidates,
  listPendingBriefJobIds,
  markBriefFailed,
  markBriefProcessing,
  saveGeneratedBriefResult,
  searchPapers,
  upsertPaperSources,
  upsertPapers
} from "./repository";
import { sanitizeErrorMessage, stripNullBytes } from "./text-sanitizer";
import type { ArxivPaperRecord, BriefGenerationJob, PaperSourceSeed } from "./types";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const BRIEF_PROCESSING_STALE_MS = 6 * 60 * 1000;
const ENABLE_WORTH_READING_SECOND_PASS = process.env.ENABLE_WORTH_READING_SECOND_PASS === "1";

function toSafeErrorMessage(value: string, fallback: string) {
  return sanitizeErrorMessage(value) ?? fallback;
}

function buildPaperSources(paper: ArxivPaperRecord): PaperSourceSeed[] {
  return [
    {
      sourceType: "metadata",
      sourceUrl: paper.sourceUrl,
      rawContent: null,
      normalizedContent: null,
      metadataJson: {
        title: paper.title,
        authors: paper.authors,
        publishedAt: paper.publishedAt?.toISOString() ?? null,
        primaryCategory: paper.primaryCategory,
        pdfUrl: paper.pdfUrl
      },
      extractionStatus: "completed",
      extractorName: "arxiv-api",
      extractorVersion: "v1",
      errorMessage: null
    },
    {
      sourceType: "abstract",
      sourceUrl: paper.sourceUrl,
      rawContent: paper.abstract,
      normalizedContent: paper.abstract,
      metadataJson: {
        source: "arxiv-abstract"
      },
      extractionStatus: paper.abstract ? "completed" : "failed",
      extractorName: "arxiv-api",
      extractorVersion: "v1",
      errorMessage: paper.abstract ? null : "Abstract missing from source feed"
    }
  ];
}

function classifyBriefError(error: unknown) {
  if (error instanceof ZodError) {
    const message =
      error.issues
        .map((issue) => {
          const path = issue.path.length > 0 ? issue.path.join(".") : "root";
          return `${path}: ${issue.message}`;
        })
        .join("; ") ?? "Brief validation failed";

    return {
      errorType: "validation_failed",
      errorMessage: toSafeErrorMessage(message, "Brief validation failed")
    };
  }

  if (error instanceof Error) {
    if (
      error.message.includes(" 429 ") ||
      error.message.includes("\"code\":\"1305\"") ||
      error.message.includes("访问量过大")
    ) {
      return {
        errorType: "rate_limited",
        errorMessage: toSafeErrorMessage(error.message, "Rate limited during brief generation")
      };
    }

    if (error.name === "AbortError" || error.message.includes("timed out")) {
      return {
        errorType: "api_timeout",
        errorMessage: toSafeErrorMessage(error.message, "Brief generation timed out")
      };
    }

    if (error.message.includes("not valid JSON")) {
      return {
        errorType: "llm_format_error",
        errorMessage: toSafeErrorMessage(error.message, "LLM returned invalid JSON")
      };
    }

    return {
      errorType: "generation_failed",
      errorMessage: toSafeErrorMessage(error.message, "Brief generation failed")
    };
  }

  return {
    errorType: "generation_failed",
    errorMessage: "Unknown brief generation error"
  };
}

function isTransientBriefError(error: unknown) {
  if (!(error instanceof Error)) {
    return false;
  }

  return (
    error.name === "AbortError" ||
    error.message.includes("This operation was aborted") ||
    error.message.includes("timed out") ||
    error.message.includes(" 429 ") ||
    error.message.includes("\"code\":\"1305\"") ||
    error.message.includes("访问量过大")
  );
}

function isEvidenceValidationFailure(error: unknown) {
  if (!(error instanceof ZodError)) {
    return false;
  }

  return error.issues.every(
    (issue) =>
      issue.path[0] === "evidence_snippets" ||
      issue.message.includes("full_brief must cover at least 2 distinct evidence fields") ||
      issue.message.includes("full_brief requires pdf_text evidence for key_results") ||
      issue.message.includes("full_brief must include at least 1 pdf_text evidence snippet")
  );
}

function buildDegradedSummary(job: BriefGenerationJob, brief: FullBriefDraft) {
  const parts = [
    brief.one_sentence_takeaway,
    brief.research_problem,
    brief.method_summary,
    brief.key_results[0],
    job.paper.abstract
  ].filter((item): item is string => Boolean(item && item.trim()));

  return parts.join("\n\n").slice(0, 1200);
}

function buildWarningFlags(input: string[]): WarningFlag[] {
  const flags = new Set<WarningFlag>();

  for (const flag of input) {
    if (
      flag === "pdf_extraction_failed" ||
      flag === "insufficient_evidence" ||
      flag === "no_experiment_section" ||
      flag === "no_method_section" ||
      flag === "abstract_only" ||
      flag === "low_text_quality" ||
      flag === "missing_key_results" ||
      flag === "no_datasets_found" ||
      flag === "datasets_extraction_failed"
    ) {
      flags.add(flag);
    }
  }

  return Array.from(flags);
}

function summarizeEvidenceValidationIssues(error: ZodError) {
  const messages: string[] = [];

  if (
    error.issues.some((issue) =>
      issue.message.includes("full_brief must cover at least 2 distinct evidence fields")
    )
  ) {
    messages.push("证据片段覆盖的字段不够，无法支撑完整结构化速览。");
  }

  if (
    error.issues.some((issue) =>
      issue.message.includes("full_brief requires pdf_text evidence for key_results")
    )
  ) {
    messages.push("关键结果缺少正文证据支撑。");
  }

  if (
    error.issues.some((issue) =>
      issue.message.includes("full_brief must include at least 1 pdf_text evidence snippet")
    )
  ) {
    messages.push("正文证据片段数量不足。");
  }

  if (messages.length === 0) {
    messages.push("当前正文证据不足，无法稳定生成完整结构化速览。");
  }

  return messages;
}

function toAutoDegradedBrief(job: BriefGenerationJob, brief: FullBriefDraft, error: ZodError) {
  const warningFlags = buildWarningFlags([
    ...brief.generation_notes.warning_flags,
    "insufficient_evidence"
  ]);
  const issueSummary = summarizeEvidenceValidationIssues(error);

  return {
    mode: "degraded_brief" as const,
    title: brief.title,
    titleTranslation: brief.title_zh,
    researchProblem: brief.research_problem,
    methodGap: brief.method_gap,
    coreInnovations: brief.core_innovations,
    methodSummary: brief.method_summary,
    datasetsTasks: brief.datasets_tasks,
    keyResults: brief.key_results,
    limitations: brief.limitations,
    oneSentenceTakeaway: brief.one_sentence_takeaway,
    summary: buildDegradedSummary(job, brief),
    summarySource: "abstract_rewrite" as const,
    whyDegraded: issueSummary.join(" "),
    knownLimits: [...issueSummary, "本次结果已自动降级，不能作为完整精读判断依据。"],
    missingCapabilities: [
      "pdf_evidence",
      "experiment_evidence",
      "full_reading_judgement"
    ] as const,
    canJudgeWorthReading: false as const,
    userMessage: "正文证据不足，当前已自动降级为低置信度简报，但仍会尽量给出粗略阅读建议。",
    usedPdfText: brief.generation_notes.used_pdf_text,
    usedAbstract: true,
    warningFlags
  };
}

async function generateStructuredBriefWithRetry(job: BriefGenerationJob) {
  const maxAttempts = 2;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await generateStructuredBrief(job);
    } catch (error) {
      lastError = error;

      if (!isTransientBriefError(error) || attempt === maxAttempts) {
        throw error;
      }

      await sleep(1500 * attempt);
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Unknown brief generation retry error");
}

async function generateWorthReadingDecisionWithRetry(job: BriefGenerationJob, brief: FullBriefDraft) {
  const maxAttempts = 1;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await generateWorthReadingDecision(job, brief);
    } catch (error) {
      lastError = error;

      if (!isTransientBriefError(error) || attempt === maxAttempts) {
        throw error;
      }

      await sleep(1200 * attempt);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Unknown worth-reading retry error");
}

function buildWorthReadingFallback(input: {
  researchProblem?: string | null;
  methodGap?: string | null;
  coreInnovations: string[];
  methodSummary?: string | null;
  keyResults: string[];
  limitations: string[];
  oneSentenceTakeaway?: string | null;
  summary?: string | null;
}) {
  let score = 0;

  if (input.researchProblem?.trim()) {
    score += 1;
  }

  if (input.methodGap?.trim()) {
    score += 1;
  }

  if (input.methodSummary?.trim()) {
    score += 1;
  }

  if (input.coreInnovations.length >= 2) {
    score += 2;
  } else if (input.coreInnovations.length === 1) {
    score += 1;
  }

  if (input.keyResults.length >= 2) {
    score += 3;
  } else if (input.keyResults.length === 1) {
    score += 2;
  }

  if (input.oneSentenceTakeaway?.trim() || input.summary?.trim()) {
    score += 1;
  }

  const hasClearLimitations = input.limitations.length > 0;

  if (score >= 4) {
    return {
      worth_reading: "yes" as const,
      worth_reading_confidence: hasClearLimitations ? ("medium" as const) : ("low" as const),
      worth_reading_reason: hasClearLimitations
        ? "从当前速览看，这篇论文至少有较明确的问题定义、方法思路或实验结果，适合作为进一步精读的候选；不过这个建议仍然偏粗略，建议结合前面的局限性部分一起判断。"
        : "从当前速览看，这篇论文已经展现出一定的方法价值或实验信号，适合先继续精读验证细节；这个建议主要用于帮助快速筛选，不是绝对结论。"
    };
  }

  if (score >= 2) {
    return {
      worth_reading: "yes" as const,
      worth_reading_confidence: "low" as const,
      worth_reading_reason:
        "当前速览里至少能看到部分研究问题、方法思路或结果信号，作为新手做初筛时可以继续读一读；这只是低置信度建议，最好结合前面的各部分速览自行决定。"
    };
  }

  return {
    worth_reading: "no" as const,
    worth_reading_confidence: "low" as const,
    worth_reading_reason:
      "当前速览里暂时没有看到足够明确的方法亮点或结果支撑，所以暂不优先建议投入更多精读时间；这只是保守建议，不是绝对结论。"
  };
}

function buildSourceSnapshotHash(input: {
  title: string;
  abstract: string | null;
  pdfText: string | null;
}) {
  const basis = input.pdfText?.trim() || input.abstract?.trim() || input.title;
  return createSourceSnapshotHash(basis);
}

export async function ingestLatestPapers(options?: { maxResults?: number }) {
  const fetched = await fetchLatestArxivPapers({
    maxResults: options?.maxResults ?? 20
  });

  const normalized = fetched.map((paper) => {
    const directionTags = inferDirectionTags({
      title: paper.title,
      abstract: paper.abstract,
      primaryCategory: paper.primaryCategory
    });

    return {
      ...paper,
      directionTags,
      hotScore: computeHotScore({
        title: paper.title,
        abstract: paper.abstract,
        publishedAt: paper.publishedAt,
        directionTags
      })
    };
  });

  const upserted = await upsertPapers(normalized);
  const persisted = await getPapersByIdentifiers(
    normalized.map((paper) => ({
      source: paper.source,
      sourcePaperId: paper.sourcePaperId
    }))
  );
  const persistedMap = new Map(
    persisted.map((item) => [`${item.source}:${item.sourcePaperId}`, item.id] as const)
  );

  await upsertPaperSources(
    normalized.flatMap((paper) => {
      const paperId = persistedMap.get(`${paper.source}:${paper.sourcePaperId}`);

      if (!paperId) {
        return [];
      }

      return buildPaperSources(paper).map((source) => ({
        paperId,
        source
      }));
    })
  );

  return {
    fetchedCount: fetched.length,
    upsertedCount: upserted.length
  };
}

export async function listRecommendations(options?: {
  direction?: string | null;
  limit?: number;
}) {
  return getRecommendations({
    direction: options?.direction ?? null,
    limit: options?.limit ?? 20
  });
}

export async function listRecommendationsSafe(options?: {
  direction?: string | null;
  limit?: number;
}) {
  try {
    return await listRecommendations(options);
  } catch {
    return [];
  }
}

export async function searchPaperCatalog(options: {
  query: string;
  limit?: number;
}) {
  return searchPapers(options);
}

export async function searchPaperCatalogSafe(options: {
  query: string;
  limit?: number;
}) {
  try {
    return await searchPaperCatalog(options);
  } catch {
    return [];
  }
}

export async function getPaperDetailSafe(paperId: string) {
  try {
    return await getPaperDetail(paperId);
  } catch {
    return null;
  }
}

export async function resolvePaperInput(query: string) {
  const normalized = normalizeArxivInput(query);

  if (!normalized) {
    return {
      status: "unsupported" as const,
      message: "当前输入框第一版只支持 arXiv 链接或 arXiv ID。"
    };
  }

  const existing = await findPaperByArxivIdentifier(normalized);

  if (existing) {
    return {
      status: "resolved" as const,
      paperId: existing.id
    };
  }

  let paper = null;

  try {
    paper = await fetchArxivPaperById(query);
  } catch (error) {
    const message =
      error instanceof Error && error.message.includes("429")
        ? "arXiv is rate limiting requests right now. Please try again in a moment."
        : "We could not resolve this arXiv link right now. Please try again shortly.";

    return {
      status: "failed" as const,
      message
    };
  }

  if (!paper) {
    return {
      status: "not_found" as const,
      message: "没有解析到对应的 arXiv 论文，请检查链接或 ID 是否正确。"
    };
  }

  const directionTags = inferDirectionTags({
    title: paper.title,
    abstract: paper.abstract,
    primaryCategory: paper.primaryCategory
  });

  const upserted = await upsertPapers([
    {
      ...paper,
      directionTags,
      hotScore: computeHotScore({
        title: paper.title,
        abstract: paper.abstract,
        publishedAt: paper.publishedAt,
        directionTags
      })
    }
  ]);

  if (upserted[0]) {
    await upsertPaperSources(
      buildPaperSources(paper).map((source) => ({
        paperId: upserted[0].id,
        source
      }))
    );

    return {
      status: "resolved" as const,
      paperId: upserted[0].id
    };
  }

  return {
    status: "failed" as const,
    message: "论文已解析，但写入数据库失败，请稍后重试。"
  };
}

export async function preparePaperForBriefGeneration(paper: {
  id: string;
  title: string;
  abstract: string | null;
  pdfUrl: string | null;
  sourceUrl: string | null;
}, options?: { forceEnqueue?: boolean }) {
  const sourceResult = await preparePdfSourceForPaper(paper);

  if (sourceResult.status === "failed") {
    return {
      paperId: paper.id,
      status: "failed" as const,
      reason: sourceResult.reason
    };
  }

  if (sourceResult.status === "already_prepared" && !options?.forceEnqueue) {
    return {
      paperId: paper.id,
      status: "already_prepared" as const
    };
  }

  const sourceSnapshotHash = buildSourceSnapshotHash({
    title: paper.title,
    abstract: paper.abstract,
    pdfText: sourceResult.normalizedPdfText
  });

  const brief = await enqueuePendingBrief({
    paperId: paper.id,
    title: paper.title,
    sourceSnapshotHash,
    usedPdfText: true,
    usedAbstract: Boolean(paper.abstract)
  });

  return {
    paperId: paper.id,
    status: "prepared" as const,
    briefId: brief.id
  };
}

async function preparePdfSourceForPaper(paper: {
  id: string;
  title: string;
  abstract: string | null;
  pdfUrl: string | null;
  sourceUrl: string | null;
}) {
  if (!paper.pdfUrl) {
    await upsertPaperSources([
      {
        paperId: paper.id,
        source: {
          sourceType: "pdf_text",
          sourceUrl: paper.sourceUrl ?? "unknown",
          rawContent: null,
          normalizedContent: null,
          metadataJson: {},
          extractionStatus: "failed",
          extractorName: "pdf-parse",
          extractorVersion: "v1",
          errorMessage: "PDF URL missing"
        }
      }
    ]);

    return {
      status: "failed" as const,
      reason: "PDF URL missing"
    };
  }

  const existingPdfSource = await getPaperSourceByType(paper.id, "pdf_text");

  if (existingPdfSource?.extractionStatus === "completed") {
    return {
      status: "already_prepared" as const,
      normalizedPdfText: existingPdfSource.normalizedContent ?? ""
    };
  }

  try {
    const pdfBuffer = await downloadPdf(paper.pdfUrl);
    const extracted = await extractPdfText(pdfBuffer);
    const safeRawText = stripNullBytes(extracted.rawText);
    const safeNormalizedText = stripNullBytes(extracted.normalizedText) ?? "";
    const sourceSnapshotHash = buildSourceSnapshotHash({
      title: paper.title,
      abstract: paper.abstract,
      pdfText: safeNormalizedText
    });

    await upsertPaperSources([
      {
        paperId: paper.id,
        source: {
          sourceType: "pdf_text",
          sourceUrl: paper.pdfUrl,
          rawContent: safeRawText,
          normalizedContent: safeNormalizedText,
          metadataJson: {
            pageCount: extracted.pageCount,
            info: extracted.info
          },
          extractionStatus: "completed",
          extractorName: "pdf-parse",
          extractorVersion: "v1",
          errorMessage: null
        }
      }
    ]);

    const brief = await enqueuePendingBrief({
      paperId: paper.id,
      title: paper.title,
      sourceSnapshotHash,
      usedPdfText: true,
      usedAbstract: Boolean(paper.abstract)
    });

    return {
      status: "prepared" as const,
      normalizedPdfText: safeNormalizedText
    };
  } catch (error) {
    const safeReason = toSafeErrorMessage(
      error instanceof Error ? error.message : "PDF extraction failed",
      "PDF extraction failed"
    );

    await upsertPaperSources([
      {
        paperId: paper.id,
        source: {
          sourceType: "pdf_text",
          sourceUrl: paper.pdfUrl,
          rawContent: null,
          normalizedContent: null,
          metadataJson: {},
          extractionStatus: "failed",
          extractorName: "pdf-parse",
          extractorVersion: "v1",
          errorMessage: safeReason
        }
      }
    ]);

    return {
      status: "failed" as const,
      reason: safeReason
    };
  }
}

export async function prepareRecentPapersForBriefs(options?: { limit?: number }) {
  const candidates = await listBriefPreparationCandidates(options?.limit ?? 10);
  const results = [];

  for (const candidate of candidates) {
    results.push(await preparePaperForBriefGeneration(candidate));
  }

  return {
    preparedCount: results.filter((item) => item.status === "prepared").length,
    alreadyPreparedCount: results.filter((item) => item.status === "already_prepared").length,
    failedCount: results.filter((item) => item.status === "failed").length,
    results
  };
}

export async function preparePaperForBriefById(paperId: string) {
  const candidate = await getBriefPreparationCandidateByPaperId(paperId);

  if (!candidate) {
    return {
      status: "not_found" as const,
      reason: "Paper not found"
    };
  }

  return preparePaperForBriefGeneration(candidate);
}

async function ensureAbstractBriefJobForPaperById(
  paperId: string,
  options?: { forceRegenerate?: boolean }
) {
  const candidate = await getBriefPreparationCandidateByPaperId(paperId);

  if (!candidate) {
    return {
      status: "not_found" as const,
      reason: "Paper not found"
    };
  }

  const sourceSnapshotHash = buildSourceSnapshotHash({
    title: candidate.title,
    abstract: candidate.abstract,
    pdfText: null
  });

  const latestBrief = await getLatestBriefRow(paperId);

  if (
    latestBrief &&
    !options?.forceRegenerate &&
    latestBrief.sourceSnapshotHash === sourceSnapshotHash &&
    (latestBrief.generationStatus === "completed" ||
      latestBrief.generationStatus === "degraded" ||
      latestBrief.generationStatus === "processing")
  ) {
    return {
      status: latestBrief.generationStatus === "processing" ? ("processing" as const) : ("already_generated" as const),
      briefId: latestBrief.id
    };
  }

  const brief = await enqueuePendingBrief({
    paperId,
    title: candidate.title,
    sourceSnapshotHash,
    usedPdfText: false,
    usedAbstract: Boolean(candidate.abstract)
  });

  return {
    status: "prepared" as const,
    briefId: brief.id
  };
}

export async function generateBriefForPaperById(
  paperId: string,
  options?: { forceRegenerate?: boolean }
) {
  if (!isLlmConfigured()) {
    return {
      status: "missing_config" as const,
      reason: "LLM_API_KEY is missing"
    };
  }

  const latestBrief = await getLatestBriefRow(paperId);

  if (!latestBrief) {
    return {
      status: "not_ready" as const,
      reason: "Prepare brief inputs first"
    };
  }

  const isOutdatedPromptVersion = latestBrief.promptVersion !== BRIEF_PROMPT_VERSION;

  if (latestBrief.generationStatus === "completed" || latestBrief.generationStatus === "degraded") {
    if (options?.forceRegenerate || isOutdatedPromptVersion) {
      const prepareResult = await preparePaperForBriefByIdWithEnqueue(paperId);

      if (prepareResult.status === "not_found") {
        return {
          status: "not_found" as const,
          reason: "Paper not found"
        };
      }

      if (prepareResult.status === "failed") {
        return {
          status: "failed" as const,
          reason: prepareResult.reason
        };
      }

      if (prepareResult.status === "prepared") {
        return processBriefGeneration(prepareResult.briefId);
      }
    }

    return {
      status: "already_generated" as const,
      briefId: latestBrief.id
    };
  }

  if (latestBrief.generationStatus === "processing") {
    const startedAt = latestBrief.startedAt instanceof Date ? latestBrief.startedAt : null;
    const isStaleProcessing =
      !startedAt || Date.now() - startedAt.getTime() >= BRIEF_PROCESSING_STALE_MS;

    if (isStaleProcessing) {
      await markBriefFailed({
        briefId: latestBrief.id,
        paperId,
        errorType: "stale_processing",
        errorMessage: "Previous brief generation stalled and was reset",
        retryCount: latestBrief.retryCount + 1
      });

      return processBriefGeneration(latestBrief.id);
    }

    return {
      status: "processing" as const,
      briefId: latestBrief.id
    };
  }

  return processBriefGeneration(latestBrief.id);
}

async function preparePaperForBriefByIdWithEnqueue(paperId: string) {
  const candidate = await getBriefPreparationCandidateByPaperId(paperId);

  if (!candidate) {
    return {
      status: "not_found" as const,
      reason: "Paper not found"
    };
  }

  return preparePaperForBriefGeneration(candidate, {
    forceEnqueue: true
  });
}

export async function resolveAndGenerateBrief(query: string) {
  const resolved = await resolvePaperInput(query);

  if (resolved.status !== "resolved") {
    return resolved;
  }

  const prepareResult = await preparePaperForBriefByIdWithEnqueue(resolved.paperId);

  if (prepareResult.status === "not_found") {
    return {
      status: "failed" as const,
      message: "Paper not found after resolve"
    };
  }

  if (prepareResult.status === "failed") {
    return {
      status: "resolved" as const,
      paperId: resolved.paperId,
      prepStatus: "failed" as const,
      reason: prepareResult.reason
    };
  }

  const briefResult = await generateBriefForPaperById(resolved.paperId, {
    forceRegenerate: true
  });

  return {
    status: "resolved" as const,
    paperId: resolved.paperId,
    prepStatus: prepareResult.status,
    briefStatus: briefResult.status,
    reason: "reason" in briefResult ? briefResult.reason : undefined
  };
}

export async function prepareAndGenerateBriefForPaperById(
  paperId: string,
  options?: { forceRegenerate?: boolean }
) {
  const prepareResult = await preparePaperForBriefByIdWithEnqueue(paperId);

  if (prepareResult.status === "not_found") {
    return {
      status: "not_found" as const,
      prepStatus: "not_found" as const,
      reason: "Paper not found"
    };
  }

  if (prepareResult.status === "failed") {
    return {
      status: "failed" as const,
      prepStatus: "failed" as const,
      reason: prepareResult.reason
    };
  }

  return {
    status: "completed" as const,
    prepStatus: prepareResult.status,
    briefStatus: "processing" as const,
    briefId: prepareResult.briefId,
    reason:
      options?.forceRegenerate === false
        ? "Brief preparation completed"
        : "Brief queued for background generation"
  };
}

export async function generateQuickBriefForPaperById(
  paperId: string,
  options?: { forceRegenerate?: boolean }
) {
  if (!isLlmConfigured()) {
    return {
      status: "missing_config" as const,
      reason: "LLM_API_KEY is missing"
    };
  }

  const ensured = await ensureAbstractBriefJobForPaperById(paperId, options);

  if (ensured.status === "not_found") {
    return ensured;
  }

  if (ensured.status === "already_generated" || ensured.status === "processing") {
    return ensured;
  }

  const job = await getBriefGenerationJob(ensured.briefId);

  if (!job) {
    return {
      status: "not_found" as const,
      reason: "Brief job not found"
    };
  }

  if (!job.paper.abstract?.trim()) {
    return {
      status: "failed" as const,
      reason: "Abstract is missing"
    };
  }

  try {
    const generated = await generateQuickBrief(job);
    const worthReadingDecision = buildWorthReadingFallback({
      researchProblem: generated.brief.research_problem ?? null,
      methodGap: generated.brief.method_gap ?? null,
      coreInnovations: generated.brief.core_innovations,
      methodSummary: generated.brief.method_summary ?? null,
      keyResults: generated.brief.key_results,
      limitations: generated.brief.limitations,
      oneSentenceTakeaway: generated.brief.one_sentence_takeaway ?? null,
      summary: generated.brief.summary
    });

    await saveGeneratedBriefResult({
      briefId: job.briefId,
      paperId: job.paperId,
      mode: "degraded_brief",
      generationStatus: "degraded",
      title: generated.brief.title,
      titleTranslation: generated.brief.title_zh,
      researchProblem: generated.brief.research_problem ?? null,
      methodGap: generated.brief.method_gap ?? null,
      coreInnovations: generated.brief.core_innovations,
      methodSummary: generated.brief.method_summary ?? null,
      datasetsTasks: generated.brief.datasets_tasks,
      keyResults: generated.brief.key_results,
      limitations: generated.brief.limitations,
      worthReading: worthReadingDecision.worth_reading,
      worthReadingConfidence: worthReadingDecision.worth_reading_confidence,
      worthReadingReason: "这是基于摘要生成的快速判断，适合先做初筛，完整版会继续补全证据后再更新建议。",
      oneSentenceTakeaway: generated.brief.one_sentence_takeaway ?? null,
      summary: generated.brief.summary,
      summarySource: generated.brief.summary_source,
      whyDegraded: generated.brief.why_degraded,
      knownLimits: generated.brief.known_limits,
      missingCapabilities: generated.brief.missing_capabilities,
      canJudgeWorthReading: false,
      userMessage: generated.brief.user_message,
      evidenceSnippets: [],
      usedPdfText: false,
      usedAbstract: true,
      warningFlags: generated.brief.generation_notes.warning_flags,
      modelName: generated.model,
      modelProvider: generated.provider,
      promptVersion: generated.promptVersion
    });

    await markBriefProcessing(job.briefId, job.paperId);

    return {
      status: "processing" as const,
      briefId: job.briefId
    };
  } catch (error) {
    const normalizedError = classifyBriefError(error);

    await markBriefFailed({
      briefId: job.briefId,
      paperId: job.paperId,
      errorType: normalizedError.errorType,
      errorMessage: normalizedError.errorMessage,
      retryCount: job.retryCount + 1
    });

    return {
      status: "failed" as const,
      reason: normalizedError.errorMessage
    };
  }
}

export async function upgradeBriefForPaperById(paperId: string) {
  const latestBrief = await getLatestBriefRow(paperId);

  if (!latestBrief) {
    return {
      status: "not_ready" as const,
      reason: "Generate a quick brief first"
    };
  }

  const candidate = await getBriefPreparationCandidateByPaperId(paperId);

  if (!candidate) {
    return {
      status: "not_found" as const,
      reason: "Paper not found"
    };
  }

  const prepareResult = await preparePdfSourceForPaper(candidate);

  if (prepareResult.status === "failed") {
    await markBriefFailed({
      briefId: latestBrief.id,
      paperId,
      errorType: "pdf_preparation_failed",
      errorMessage: prepareResult.reason,
      retryCount: latestBrief.retryCount + 1
    });

    return {
      status: "failed" as const,
      reason: prepareResult.reason
    };
  }

  return processBriefGeneration(latestBrief.id);
}

export async function processBriefGeneration(briefId: string) {
  const job = await getBriefGenerationJob(briefId);

  if (!job) {
    return {
      status: "not_found" as const,
      reason: "Brief job not found"
    };
  }

  const pdfSource = job.sources.find((source) => source.sourceType === "pdf_text");
  const hasAnyContent = Boolean(job.paper.abstract?.trim() || pdfSource?.normalizedContent?.trim());

  if (!hasAnyContent) {
    const errorType = "no_content";
    const errorMessage = "No abstract or pdf_text available for brief generation";

    await markBriefFailed({
      briefId: job.briefId,
      paperId: job.paperId,
      errorType,
      errorMessage,
      retryCount: job.retryCount + 1
    });

    return {
      status: "failed" as const,
      reason: errorMessage
    };
  }

  await markBriefProcessing(job.briefId, job.paperId);

  try {
    const generated = await generateStructuredBriefWithRetry(job);

    if (generated.brief.mode === "full_brief") {
      try {
        fullBriefDraftSchema.parse(generated.brief);
      } catch (error) {
        if (error instanceof ZodError && isEvidenceValidationFailure(error)) {
          const degraded = toAutoDegradedBrief(job, generated.brief, error);
          const degradedWorthReading = buildWorthReadingFallback({
            researchProblem: degraded.researchProblem,
            methodGap: degraded.methodGap,
            coreInnovations: degraded.coreInnovations,
            methodSummary: degraded.methodSummary,
            keyResults: degraded.keyResults,
            limitations: degraded.limitations,
            oneSentenceTakeaway: degraded.oneSentenceTakeaway,
            summary: degraded.summary
          });

          await saveGeneratedBriefResult({
            briefId: job.briefId,
            paperId: job.paperId,
            mode: "degraded_brief",
            generationStatus: "degraded",
            title: degraded.title,
            titleTranslation: degraded.titleTranslation,
            researchProblem: degraded.researchProblem,
            methodGap: degraded.methodGap,
            coreInnovations: degraded.coreInnovations,
            methodSummary: degraded.methodSummary,
            datasetsTasks: degraded.datasetsTasks,
            keyResults: degraded.keyResults,
            limitations: degraded.limitations,
            worthReading: degradedWorthReading.worth_reading,
            worthReadingConfidence: degradedWorthReading.worth_reading_confidence,
            worthReadingReason: degradedWorthReading.worth_reading_reason,
            oneSentenceTakeaway: degraded.oneSentenceTakeaway,
            summary: degraded.summary,
            summarySource: degraded.summarySource,
            whyDegraded: degraded.whyDegraded,
            knownLimits: degraded.knownLimits,
            missingCapabilities: [...degraded.missingCapabilities],
            canJudgeWorthReading: false,
            userMessage: degraded.userMessage,
            evidenceSnippets: [],
            usedPdfText: degraded.usedPdfText,
            usedAbstract: degraded.usedAbstract,
            warningFlags: degraded.warningFlags,
            modelName: generated.model,
            modelProvider: generated.provider,
            promptVersion: generated.promptVersion
          });

          return {
            status: "degraded" as const,
            briefId: job.briefId
          };
        }

        throw error;
      }

      let worthReadingDecision:
        | {
            worth_reading: "yes" | "no";
            worth_reading_confidence: "high" | "medium" | "low";
            worth_reading_reason: string;
          }
        | null = null;
      let usedWorthReadingFallback = false;

      if (ENABLE_WORTH_READING_SECOND_PASS) {
        try {
          const worthReadingResult = await generateWorthReadingDecisionWithRetry(job, generated.brief);
          worthReadingDecision = worthReadingResult.decision;

          fullBriefSchema.parse({
            ...generated.brief,
            ...worthReadingDecision
          });
        } catch {
          worthReadingDecision = buildWorthReadingFallback({
            researchProblem: generated.brief.research_problem,
            methodGap: generated.brief.method_gap,
            coreInnovations: generated.brief.core_innovations,
            methodSummary: generated.brief.method_summary,
            keyResults: generated.brief.key_results,
            limitations: generated.brief.limitations,
            oneSentenceTakeaway: generated.brief.one_sentence_takeaway
          });
          usedWorthReadingFallback = true;
        }
      } else {
        worthReadingDecision = buildWorthReadingFallback({
          researchProblem: generated.brief.research_problem,
          methodGap: generated.brief.method_gap,
          coreInnovations: generated.brief.core_innovations,
          methodSummary: generated.brief.method_summary,
          keyResults: generated.brief.key_results,
          limitations: generated.brief.limitations,
          oneSentenceTakeaway: generated.brief.one_sentence_takeaway
        });
        usedWorthReadingFallback = true;
      }

      await saveGeneratedBriefResult({
        briefId: job.briefId,
        paperId: job.paperId,
        mode: "full_brief",
        generationStatus: "completed",
        title: generated.brief.title,
        titleTranslation: generated.brief.title_zh,
        researchProblem: generated.brief.research_problem,
        methodGap: generated.brief.method_gap,
        coreInnovations: generated.brief.core_innovations,
        methodSummary: generated.brief.method_summary,
        datasetsTasks: generated.brief.datasets_tasks,
        keyResults: generated.brief.key_results,
        limitations: generated.brief.limitations,
        worthReading: worthReadingDecision?.worth_reading ?? null,
        worthReadingConfidence: worthReadingDecision?.worth_reading_confidence ?? null,
        worthReadingReason: worthReadingDecision?.worth_reading_reason ?? null,
        oneSentenceTakeaway: generated.brief.one_sentence_takeaway,
        summary: null,
        summarySource: null,
        whyDegraded: null,
        knownLimits: [],
        missingCapabilities: [],
        canJudgeWorthReading: worthReadingDecision ? !usedWorthReadingFallback : false,
        userMessage: null,
        evidenceSnippets: generated.brief.evidence_snippets.map((item) => ({
          field: item.field,
          section: item.section,
          quote: item.quote,
          sourceType: item.source_type,
          pageHint: item.page_hint,
          confidence: item.confidence
        })),
        usedPdfText: generated.brief.generation_notes.used_pdf_text,
        usedAbstract: generated.brief.generation_notes.used_abstract,
        warningFlags: generated.brief.generation_notes.warning_flags,
        modelName: generated.model,
        modelProvider: generated.provider,
        promptVersion: generated.promptVersion
      });

      return {
        status: "completed" as const,
        briefId: job.briefId
      };
    }

    const degradedWorthReading = buildWorthReadingFallback({
      researchProblem: generated.brief.research_problem ?? null,
      methodGap: generated.brief.method_gap ?? null,
      coreInnovations: generated.brief.core_innovations,
      methodSummary: generated.brief.method_summary ?? null,
      keyResults: generated.brief.key_results,
      limitations: generated.brief.limitations,
      oneSentenceTakeaway: generated.brief.one_sentence_takeaway ?? null,
      summary: generated.brief.summary
    });

    await saveGeneratedBriefResult({
      briefId: job.briefId,
      paperId: job.paperId,
      mode: "degraded_brief",
      generationStatus: "degraded",
      title: generated.brief.title,
      titleTranslation: generated.brief.title_zh,
      researchProblem: generated.brief.research_problem ?? null,
      methodGap: generated.brief.method_gap ?? null,
      coreInnovations: generated.brief.core_innovations,
      methodSummary: generated.brief.method_summary ?? null,
      datasetsTasks: generated.brief.datasets_tasks,
      keyResults: generated.brief.key_results,
      limitations: generated.brief.limitations,
      worthReading: degradedWorthReading.worth_reading,
      worthReadingConfidence: degradedWorthReading.worth_reading_confidence,
      worthReadingReason: degradedWorthReading.worth_reading_reason,
      oneSentenceTakeaway: generated.brief.one_sentence_takeaway ?? null,
      summary: generated.brief.summary,
      summarySource: generated.brief.summary_source,
      whyDegraded: generated.brief.why_degraded,
      knownLimits: generated.brief.known_limits,
      missingCapabilities: generated.brief.missing_capabilities,
      canJudgeWorthReading: false,
      userMessage: generated.brief.user_message,
      evidenceSnippets: [],
      usedPdfText: generated.brief.generation_notes.used_pdf_text,
      usedAbstract: generated.brief.generation_notes.used_abstract,
      warningFlags: generated.brief.generation_notes.warning_flags,
      modelName: generated.model,
      modelProvider: generated.provider,
      promptVersion: generated.promptVersion
    });

    return {
      status: "degraded" as const,
      briefId: job.briefId
    };
  } catch (error) {
    const normalizedError = classifyBriefError(error);

    await markBriefFailed({
      briefId: job.briefId,
      paperId: job.paperId,
      errorType: normalizedError.errorType,
      errorMessage: normalizedError.errorMessage,
      retryCount: job.retryCount + 1
    });

    return {
      status: "failed" as const,
      reason: normalizedError.errorMessage
    };
  }
}

export async function processPendingBriefs(options?: { limit?: number }) {
  if (!isLlmConfigured()) {
    return {
      status: "missing_config" as const,
      reason: "LLM_API_KEY is missing"
    };
  }

  const pendingJobs = await listPendingBriefJobIds(options?.limit ?? 3);
  const results = [];

  for (const job of pendingJobs) {
    results.push(await processBriefGeneration(job.briefId));
  }

  return {
    status: "completed" as const,
    processedCount: results.length,
    completedCount: results.filter((item) => item.status === "completed").length,
    degradedCount: results.filter((item) => item.status === "degraded").length,
    failedCount: results.filter((item) => item.status === "failed").length,
    results
  };
}
