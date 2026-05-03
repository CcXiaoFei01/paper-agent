import { and, arrayContains, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";

import { getDb } from "@/server/db/client";
import { paperBriefs, paperSources, papers } from "@/server/db/schema";

import { sanitizeErrorMessage, stripNullBytes } from "./text-sanitizer";
import type {
  ArxivPaperRecord,
  BriefGenerationJob,
  BriefPreparationCandidate,
  DirectionTag,
  PaperBriefView,
  PaperDetail,
  PaperSourceSeed,
  RecommendationItem,
  SearchResultItem
} from "./types";

function asStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function asDatasetsTasks(value: unknown) {
  if (!value || typeof value !== "object") {
    return {
      items: [],
      status: "extraction_failed" as const
    };
  }

  const record = value as Record<string, unknown>;
  const status: "found" | "not_applicable" | "extraction_failed" =
    record.status === "found" ||
    record.status === "not_applicable" ||
    record.status === "extraction_failed"
      ? record.status
      : "extraction_failed";

  return {
    items: asStringArray(record.items),
    status
  };
}

function asEvidenceSnippets(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      field: typeof item.field === "string" ? item.field : "unknown",
      section: typeof item.section === "string" ? item.section : "Unknown",
      quote: typeof item.quote === "string" ? item.quote : "",
      sourceType: (
        item.sourceType === "pdf_text" ||
        item.sourceType === "abstract" ||
        item.source_type === "pdf_text" ||
        item.source_type === "abstract"
          ? (item.sourceType ?? item.source_type)
          : "abstract"
      ) as "pdf_text" | "abstract",
      pageHint: typeof item.pageHint === "number"
        ? item.pageHint
        : typeof item.page_hint === "number"
          ? item.page_hint
          : undefined,
      confidence: (
        item.confidence === "high" || item.confidence === "medium" || item.confidence === "low"
          ? item.confidence
          : "low"
      ) as "high" | "medium" | "low"
    }))
    .filter((item) => item.quote.length > 0);
}

function buildSearchSnippet(text: string | null, query: string) {
  if (!text) {
    return null;
  }

  const normalizedText = text.replace(/\s+/g, " ").trim();
  const index = normalizedText.toLowerCase().indexOf(query.toLowerCase());
  const start = index >= 0 ? Math.max(0, index - 80) : 0;
  const snippet = normalizedText.slice(start, start + 220);
  const prefix = start > 0 ? "..." : "";
  const suffix = start + 220 < normalizedText.length ? "..." : "";

  return `${prefix}${snippet}${suffix}`;
}

function detectSearchMatchType(row: {
  title: string;
  abstract: string | null;
  authors: unknown;
  sourcePaperId: string;
  primaryCategory: string | null;
}, query: string): SearchResultItem["matchType"] {
  const needle = query.toLowerCase();

  if (row.title.toLowerCase().includes(needle)) {
    return "title";
  }

  if (row.sourcePaperId.toLowerCase().includes(needle)) {
    return "identifier";
  }

  if (asStringArray(row.authors).join(" ").toLowerCase().includes(needle)) {
    return "author";
  }

  if ((row.primaryCategory ?? "").toLowerCase().includes(needle)) {
    return "category";
  }

  return "abstract";
}

function mapBriefRowToView(
  row:
    | {
        id: string;
        mode: "full_brief" | "degraded_brief" | null;
        generationStatus: "pending" | "processing" | "completed" | "degraded" | "failed";
        language: string;
        title: string;
        titleTranslation: string | null;
        researchProblem: string | null;
        methodGap: string | null;
        coreInnovations: string[];
        methodSummary: string | null;
        datasetsTasks: { items: string[]; status: "found" | "not_applicable" | "extraction_failed" };
        keyResults: string[];
        limitations: string[];
        worthReading: string | null;
        worthReadingConfidence: string | null;
        worthReadingReason: string | null;
        oneSentenceTakeaway: string | null;
        summary: string | null;
        summarySource: string | null;
        whyDegraded: string | null;
        knownLimits: string[];
        missingCapabilities: string[];
        canJudgeWorthReading: boolean | null;
        userMessage: string | null;
        evidenceSnippets: Array<{
          field: string;
          section: string;
          quote: string;
          sourceType: "pdf_text" | "abstract";
          pageHint?: number;
          confidence: "high" | "medium" | "low";
        }>;
        warningFlags: string[];
        usedPdfText: boolean;
        usedAbstract: boolean;
        modelName: string | null;
        modelProvider: string | null;
        promptVersion: string | null;
        errorType: string | null;
        errorMessage: string | null;
        completedAt: Date | null;
        createdAt: Date;
      }
    | undefined
): PaperBriefView | null {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    mode: row.mode,
    generationStatus: row.generationStatus,
    language: row.language,
    title: row.title,
    titleTranslation: row.titleTranslation,
    researchProblem: row.researchProblem,
    methodGap: row.methodGap,
    coreInnovations: asStringArray(row.coreInnovations),
    methodSummary: row.methodSummary,
    datasetsTasks: asDatasetsTasks(row.datasetsTasks),
    keyResults: asStringArray(row.keyResults),
    limitations: asStringArray(row.limitations),
    worthReading: row.worthReading,
    worthReadingConfidence: row.worthReadingConfidence,
    worthReadingReason: row.worthReadingReason,
    oneSentenceTakeaway: row.oneSentenceTakeaway,
    summary: row.summary,
    summarySource: row.summarySource,
    whyDegraded: row.whyDegraded,
    knownLimits: asStringArray(row.knownLimits),
    missingCapabilities: asStringArray(row.missingCapabilities),
    canJudgeWorthReading: row.canJudgeWorthReading,
    userMessage: row.userMessage,
    evidenceSnippets: asEvidenceSnippets(row.evidenceSnippets),
    usedPdfText: row.usedPdfText,
    usedAbstract: row.usedAbstract,
    warningFlags: asStringArray(row.warningFlags),
    modelName: row.modelName,
    modelProvider: row.modelProvider,
    promptVersion: row.promptVersion,
    errorType: row.errorType,
    errorMessage: row.errorMessage,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString()
  };
}

export async function upsertPapers(
  records: Array<
    ArxivPaperRecord & {
      directionTags: DirectionTag[];
      hotScore: number;
    }
  >
) {
  const db = getDb();

  if (records.length === 0) {
    return [];
  }

  return db
    .insert(papers)
    .values(
      records.map((record) => ({
        source: record.source,
        sourcePaperId: record.sourcePaperId,
        title: record.title,
        abstract: record.abstract,
        authors: record.authors,
        publishedAt: record.publishedAt,
        sourceUrl: record.sourceUrl,
        pdfUrl: record.pdfUrl,
        primaryCategory: record.primaryCategory,
        directionTags: record.directionTags,
        hotScore: record.hotScore,
        lastSyncedAt: new Date()
      }))
    )
    .onConflictDoUpdate({
      target: [papers.source, papers.sourcePaperId],
      set: {
        title: sql`excluded.title`,
        abstract: sql`excluded.abstract`,
        authors: sql`excluded.authors`,
        publishedAt: sql`excluded.published_at`,
        sourceUrl: sql`excluded.source_url`,
        pdfUrl: sql`excluded.pdf_url`,
        primaryCategory: sql`excluded.primary_category`,
        directionTags: sql`excluded.direction_tags`,
        hotScore: sql`excluded.hot_score`,
        lastSyncedAt: sql`excluded.last_synced_at`,
        updatedAt: new Date()
      }
    })
    .returning({
      id: papers.id,
      sourcePaperId: papers.sourcePaperId,
      source: papers.source
    });
}

export async function upsertPaperSources(
  records: Array<{
    paperId: string;
    source: PaperSourceSeed;
  }>
) {
  const db = getDb();

  if (records.length === 0) {
    return [];
  }

  return db
    .insert(paperSources)
    .values(
      records.map((record) => ({
        paperId: record.paperId,
        sourceType: record.source.sourceType,
        sourceUrl: stripNullBytes(record.source.sourceUrl) ?? record.source.sourceUrl,
        rawContent: stripNullBytes(record.source.rawContent),
        normalizedContent: stripNullBytes(record.source.normalizedContent),
        metadataJson: record.source.metadataJson,
        extractionStatus: record.source.extractionStatus,
        extractorName: record.source.extractorName,
        extractorVersion: record.source.extractorVersion,
        errorMessage: sanitizeErrorMessage(record.source.errorMessage)
      }))
    )
    .onConflictDoUpdate({
      target: [paperSources.paperId, paperSources.sourceType],
      set: {
        sourceUrl: sql`excluded.source_url`,
        rawContent: sql`excluded.raw_content`,
        normalizedContent: sql`excluded.normalized_content`,
        metadataJson: sql`excluded.metadata_json`,
        extractionStatus: sql`excluded.extraction_status`,
        extractorName: sql`excluded.extractor_name`,
        extractorVersion: sql`excluded.extractor_version`,
        errorMessage: sql`excluded.error_message`,
        updatedAt: new Date()
      }
    })
    .returning({
      paperId: paperSources.paperId,
      sourceType: paperSources.sourceType
    });
}

export async function getRecommendations(options?: {
  direction?: string | null;
  limit?: number;
  offset?: number;
  daysWindow?: number;
}): Promise<RecommendationItem[]> {
  const db = getDb();
  const limit = options?.limit ?? 20;
  const offset = options?.offset ?? 0;
  const daysWindow = options?.daysWindow ?? 7;
  const publishedAfter = new Date(Date.now() - daysWindow * 24 * 60 * 60 * 1000);

  const whereClause = options?.direction
    ? and(
        sql`${papers.publishedAt} >= ${publishedAfter}`,
        arrayContains(papers.directionTags, [options.direction])
      )
    : sql`${papers.publishedAt} >= ${publishedAfter}`;

  const rows = await db
    .select({
      id: papers.id,
      title: papers.title,
      authors: papers.authors,
      publishedAt: papers.publishedAt,
      directionTags: papers.directionTags,
      source: papers.source,
      sourceUrl: papers.sourceUrl,
      hotScore: papers.hotScore,
      primaryCategory: papers.primaryCategory
    })
    .from(papers)
    .where(whereClause)
    .orderBy(desc(papers.hotScore), desc(papers.publishedAt))
    .offset(offset)
    .limit(limit);

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    authors: asStringArray(row.authors),
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    directionTags: asStringArray(row.directionTags),
    source: row.source,
    sourceUrl: row.sourceUrl,
    hotScore: row.hotScore,
    primaryCategory: row.primaryCategory
  }));
}

export async function countRecommendations(options?: {
  direction?: string | null;
  daysWindow?: number;
}) {
  const db = getDb();
  const daysWindow = options?.daysWindow ?? 7;
  const publishedAfter = new Date(Date.now() - daysWindow * 24 * 60 * 60 * 1000);

  const whereClause = options?.direction
    ? and(
        sql`${papers.publishedAt} >= ${publishedAfter}`,
        arrayContains(papers.directionTags, [options.direction])
      )
    : sql`${papers.publishedAt} >= ${publishedAfter}`;

  const rows = await db
    .select({
      count: sql<number>`count(*)`
    })
    .from(papers)
    .where(whereClause);

  return Number(rows[0]?.count ?? 0);
}

export async function searchPapers(options: {
  query: string;
  limit?: number;
}): Promise<SearchResultItem[]> {
  const db = getDb();
  const query = options.query.trim();
  const limit = options.limit ?? 20;

  if (!query) {
    return [];
  }

  const pattern = `%${query}%`;

  const rows = await db
    .select({
      id: papers.id,
      sourcePaperId: papers.sourcePaperId,
      title: papers.title,
      abstract: papers.abstract,
      authors: papers.authors,
      publishedAt: papers.publishedAt,
      directionTags: papers.directionTags,
      source: papers.source,
      sourceUrl: papers.sourceUrl,
      hotScore: papers.hotScore,
      primaryCategory: papers.primaryCategory
    })
    .from(papers)
    .where(
      or(
        ilike(papers.title, pattern),
        ilike(papers.abstract, pattern),
        ilike(papers.sourcePaperId, pattern),
        ilike(papers.primaryCategory, pattern),
        sql`${papers.authors}::text ILIKE ${pattern}`
      )
    )
    .orderBy(
      desc(sql<number>`CASE WHEN ${papers.title} ILIKE ${pattern} THEN 1 ELSE 0 END`),
      desc(papers.hotScore),
      desc(papers.publishedAt)
    )
    .limit(limit);

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    authors: asStringArray(row.authors),
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    directionTags: asStringArray(row.directionTags),
    source: row.source,
    sourceUrl: row.sourceUrl,
    hotScore: row.hotScore,
    primaryCategory: row.primaryCategory,
    abstractSnippet: buildSearchSnippet(row.abstract, query),
    matchType: detectSearchMatchType(row, query)
  }));
}

export async function markRecommendationImpression(paperId: string) {
  const db = getDb();

  await db
    .update(papers)
    .set({
      updatedAt: new Date()
    })
    .where(eq(papers.id, paperId));
}

export async function getPaperDetail(paperId: string): Promise<PaperDetail | null> {
  const db = getDb();

  const row = await db
    .select({
      id: papers.id,
      sourcePaperId: papers.sourcePaperId,
      title: papers.title,
      abstract: papers.abstract,
      authors: papers.authors,
      publishedAt: papers.publishedAt,
      source: papers.source,
      sourceUrl: papers.sourceUrl,
      pdfUrl: papers.pdfUrl,
      primaryCategory: papers.primaryCategory,
      directionTags: papers.directionTags,
      hotScore: papers.hotScore,
      briefMode: papers.briefMode,
      briefGenerationStatus: papers.briefGenerationStatus,
      latestBriefId: papers.latestBriefId
    })
    .from(papers)
    .where(eq(papers.id, paperId))
    .limit(1);

  const paper = row[0];

  if (!paper) {
    return null;
  }

  const sourceRowsPromise = db
    .select({
      sourceType: paperSources.sourceType,
      extractionStatus: paperSources.extractionStatus,
      extractorName: paperSources.extractorName,
      updatedAt: paperSources.updatedAt
    })
    .from(paperSources)
    .where(eq(paperSources.paperId, paperId))
    .orderBy(paperSources.sourceType);

  const briefRowsPromise = paper.latestBriefId
    ? db
        .select({
          id: paperBriefs.id,
          mode: paperBriefs.mode,
          generationStatus: paperBriefs.generationStatus,
          language: paperBriefs.language,
          title: paperBriefs.title,
          titleTranslation: paperBriefs.titleTranslation,
          researchProblem: paperBriefs.researchProblem,
          methodGap: paperBriefs.methodGap,
          coreInnovations: paperBriefs.coreInnovations,
          methodSummary: paperBriefs.methodSummary,
          datasetsTasks: paperBriefs.datasetsTasks,
          keyResults: paperBriefs.keyResults,
          limitations: paperBriefs.limitations,
          worthReading: paperBriefs.worthReading,
          worthReadingConfidence: paperBriefs.worthReadingConfidence,
          worthReadingReason: paperBriefs.worthReadingReason,
          oneSentenceTakeaway: paperBriefs.oneSentenceTakeaway,
          summary: paperBriefs.summary,
          summarySource: paperBriefs.summarySource,
          whyDegraded: paperBriefs.whyDegraded,
          knownLimits: paperBriefs.knownLimits,
          missingCapabilities: paperBriefs.missingCapabilities,
          canJudgeWorthReading: paperBriefs.canJudgeWorthReading,
          userMessage: paperBriefs.userMessage,
          evidenceSnippets: paperBriefs.evidenceSnippets,
          usedPdfText: paperBriefs.usedPdfText,
          usedAbstract: paperBriefs.usedAbstract,
          warningFlags: paperBriefs.warningFlags,
          modelName: paperBriefs.modelName,
          modelProvider: paperBriefs.modelProvider,
          promptVersion: paperBriefs.promptVersion,
          errorType: paperBriefs.errorType,
          errorMessage: paperBriefs.errorMessage,
          completedAt: paperBriefs.completedAt,
          createdAt: paperBriefs.createdAt
        })
        .from(paperBriefs)
        .where(eq(paperBriefs.id, paper.latestBriefId))
        .limit(1)
    : Promise.resolve([]);

  const [sourceRows, briefRows] = await Promise.all([sourceRowsPromise, briefRowsPromise]);

  return {
    id: paper.id,
    sourcePaperId: paper.sourcePaperId,
    title: paper.title,
    abstract: paper.abstract,
    authors: asStringArray(paper.authors),
    publishedAt: paper.publishedAt ? paper.publishedAt.toISOString() : null,
    source: paper.source,
    sourceUrl: paper.sourceUrl,
    pdfUrl: paper.pdfUrl,
    primaryCategory: paper.primaryCategory,
    directionTags: asStringArray(paper.directionTags),
    hotScore: paper.hotScore,
    briefMode: paper.briefMode,
    briefGenerationStatus: paper.briefGenerationStatus,
    latestBrief: mapBriefRowToView(briefRows[0]),
    sourceEntries: sourceRows.map((sourceRow) => ({
      sourceType: sourceRow.sourceType,
      extractionStatus: sourceRow.extractionStatus,
      extractorName: sourceRow.extractorName,
      updatedAt: sourceRow.updatedAt ? sourceRow.updatedAt.toISOString() : null
    }))
  };
}

export async function findPaperByArxivIdentifier(input: {
  normalizedId: string;
  baseId: string;
}) {
  const db = getDb();

  const rows = await db
    .select({
      id: papers.id
    })
    .from(papers)
    .where(
      and(
        eq(papers.source, "arxiv"),
        sql`${papers.sourcePaperId} = ${input.normalizedId} OR ${papers.sourcePaperId} LIKE ${`${input.baseId}v%`}`
      )
    )
    .orderBy(desc(papers.publishedAt))
    .limit(1);

  return rows[0] ?? null;
}

export async function getPapersByIdentifiers(
  identifiers: Array<{
    source: "arxiv" | "openreview" | "manual";
    sourcePaperId: string;
  }>
) {
  const db = getDb();

  if (identifiers.length === 0) {
    return [];
  }

  const arxivIds = identifiers
    .filter((item) => item.source === "arxiv")
    .map((item) => item.sourcePaperId);

  if (arxivIds.length === 0) {
    return [];
  }

  return db
    .select({
      id: papers.id,
      source: papers.source,
      sourcePaperId: papers.sourcePaperId
    })
    .from(papers)
    .where(and(eq(papers.source, "arxiv"), inArray(papers.sourcePaperId, arxivIds)));
}

export async function listBriefPreparationCandidates(limit = 10): Promise<BriefPreparationCandidate[]> {
  const db = getDb();

  const rows = await db
    .select({
      id: papers.id,
      title: papers.title,
      abstract: papers.abstract,
      pdfUrl: papers.pdfUrl,
      sourceUrl: papers.sourceUrl,
      source: papers.source
    })
    .from(papers)
    .orderBy(desc(papers.publishedAt), desc(papers.hotScore))
    .limit(limit);

  return rows;
}

export async function getBriefPreparationCandidateByPaperId(
  paperId: string
): Promise<BriefPreparationCandidate | null> {
  const db = getDb();

  const rows = await db
    .select({
      id: papers.id,
      title: papers.title,
      abstract: papers.abstract,
      pdfUrl: papers.pdfUrl,
      sourceUrl: papers.sourceUrl,
      source: papers.source
    })
    .from(papers)
    .where(eq(papers.id, paperId))
    .limit(1);

  return rows[0] ?? null;
}

export async function getPaperSourceByType(
  paperId: string,
  sourceType: "metadata" | "abstract" | "pdf_text"
) {
  const db = getDb();

  const rows = await db
    .select({
      id: paperSources.id,
      sourceUrl: paperSources.sourceUrl,
      extractionStatus: paperSources.extractionStatus,
      normalizedContent: paperSources.normalizedContent,
      errorMessage: paperSources.errorMessage,
      updatedAt: paperSources.updatedAt
    })
    .from(paperSources)
    .where(and(eq(paperSources.paperId, paperId), eq(paperSources.sourceType, sourceType)))
    .limit(1);

  return rows[0] ?? null;
}

export async function enqueuePendingBrief(input: {
  paperId: string;
  title: string;
  sourceSnapshotHash: string;
  usedPdfText: boolean;
  usedAbstract: boolean;
}) {
  const db = getDb();

  const existingRows = await db
    .select({
      id: paperBriefs.id,
      generationStatus: paperBriefs.generationStatus,
      sourceSnapshotHash: paperBriefs.sourceSnapshotHash
    })
    .from(paperBriefs)
    .where(eq(paperBriefs.paperId, input.paperId))
    .orderBy(desc(paperBriefs.createdAt))
    .limit(1);

  const existing = existingRows[0];

  if (
    existing &&
    (existing.generationStatus === "pending" || existing.generationStatus === "processing") &&
    existing.sourceSnapshotHash === input.sourceSnapshotHash
  ) {
    return existing;
  }

  const inserted = await db
    .insert(paperBriefs)
    .values({
      paperId: input.paperId,
      title: input.title,
      generationStatus: "pending",
      usedPdfText: input.usedPdfText,
      usedAbstract: input.usedAbstract,
      sourceSnapshotHash: input.sourceSnapshotHash
    })
    .returning({
      id: paperBriefs.id,
      generationStatus: paperBriefs.generationStatus,
      sourceSnapshotHash: paperBriefs.sourceSnapshotHash
    });

  const brief = inserted[0];

  await db
    .update(papers)
    .set({
      latestBriefId: brief.id,
      briefGenerationStatus: "pending",
      updatedAt: new Date()
    })
    .where(eq(papers.id, input.paperId));

  return brief;
}

export async function getLatestBriefRow(paperId: string) {
  const db = getDb();

  const rows = await db
    .select({
      id: paperBriefs.id,
      generationStatus: paperBriefs.generationStatus,
      sourceSnapshotHash: paperBriefs.sourceSnapshotHash,
      retryCount: paperBriefs.retryCount,
      promptVersion: paperBriefs.promptVersion
    })
    .from(paperBriefs)
    .where(eq(paperBriefs.paperId, paperId))
    .orderBy(desc(paperBriefs.createdAt))
    .limit(1);

  return rows[0] ?? null;
}

export async function listPendingBriefJobIds(limit = 5) {
  const db = getDb();

  return db
    .select({
      briefId: paperBriefs.id
    })
    .from(paperBriefs)
    .where(eq(paperBriefs.generationStatus, "pending"))
    .orderBy(asc(paperBriefs.createdAt))
    .limit(limit);
}

export async function getBriefGenerationJob(briefId: string): Promise<BriefGenerationJob | null> {
  const db = getDb();

  const briefRows = await db
    .select({
      briefId: paperBriefs.id,
      paperId: paperBriefs.paperId,
      retryCount: paperBriefs.retryCount,
      sourceSnapshotHash: paperBriefs.sourceSnapshotHash,
      generationStatus: paperBriefs.generationStatus,
      title: papers.title,
      abstract: papers.abstract,
      authors: papers.authors,
      publishedAt: papers.publishedAt,
      source: papers.source,
      sourcePaperId: papers.sourcePaperId,
      sourceUrl: papers.sourceUrl,
      pdfUrl: papers.pdfUrl,
      primaryCategory: papers.primaryCategory,
      directionTags: papers.directionTags
    })
    .from(paperBriefs)
    .innerJoin(papers, eq(paperBriefs.paperId, papers.id))
    .where(eq(paperBriefs.id, briefId))
    .limit(1);

  const row = briefRows[0];

  if (!row) {
    return null;
  }

  const sourceRows = await db
    .select({
      sourceType: paperSources.sourceType,
      sourceUrl: paperSources.sourceUrl,
      extractionStatus: paperSources.extractionStatus,
      normalizedContent: paperSources.normalizedContent,
      metadataJson: paperSources.metadataJson,
      errorMessage: paperSources.errorMessage
    })
    .from(paperSources)
    .where(eq(paperSources.paperId, row.paperId))
    .orderBy(paperSources.sourceType);

  return {
    briefId: row.briefId,
    paperId: row.paperId,
    retryCount: row.retryCount,
    sourceSnapshotHash: row.sourceSnapshotHash,
    generationStatus: row.generationStatus,
    paper: {
      id: row.paperId,
      title: row.title,
      abstract: row.abstract,
      authors: asStringArray(row.authors),
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
      source: row.source,
      sourcePaperId: row.sourcePaperId,
      sourceUrl: row.sourceUrl,
      pdfUrl: row.pdfUrl,
      primaryCategory: row.primaryCategory,
      directionTags: asStringArray(row.directionTags)
    },
    sources: sourceRows.map((sourceRow) => ({
      sourceType: sourceRow.sourceType,
      sourceUrl: sourceRow.sourceUrl,
      extractionStatus: sourceRow.extractionStatus,
      normalizedContent: sourceRow.normalizedContent,
      metadataJson:
        sourceRow.metadataJson && typeof sourceRow.metadataJson === "object"
          ? (sourceRow.metadataJson as Record<string, unknown>)
          : {},
      errorMessage: sourceRow.errorMessage
    }))
  };
}

export async function markBriefProcessing(briefId: string, paperId: string) {
  const db = getDb();
  const now = new Date();

  await db
    .update(paperBriefs)
    .set({
      generationStatus: "processing",
      startedAt: now,
      errorType: null,
      errorMessage: null,
      updatedAt: now
    })
    .where(eq(paperBriefs.id, briefId));

  await db
    .update(papers)
    .set({
      latestBriefId: briefId,
      briefGenerationStatus: "processing",
      updatedAt: now
    })
    .where(eq(papers.id, paperId));
}

export async function saveGeneratedBriefResult(input: {
  briefId: string;
  paperId: string;
  mode: "full_brief" | "degraded_brief";
  generationStatus: "completed" | "degraded";
  title: string;
  titleTranslation: string | null;
  researchProblem: string | null;
  methodGap: string | null;
  coreInnovations: string[];
  methodSummary: string | null;
  datasetsTasks: {
    items: string[];
    status: "found" | "not_applicable" | "extraction_failed";
  };
  keyResults: string[];
  limitations: string[];
  worthReading: string | null;
  worthReadingConfidence: string | null;
  worthReadingReason: string | null;
  oneSentenceTakeaway: string | null;
  summary: string | null;
  summarySource: string | null;
  whyDegraded: string | null;
  knownLimits: string[];
  missingCapabilities: string[];
  canJudgeWorthReading: boolean | null;
  userMessage: string | null;
  evidenceSnippets: Array<{
    field: string;
    section: string;
    quote: string;
    sourceType: "pdf_text" | "abstract";
    pageHint?: number;
    confidence: "high" | "medium" | "low";
  }>;
  usedPdfText: boolean;
  usedAbstract: boolean;
  warningFlags: string[];
  modelName: string;
  modelProvider: string;
  promptVersion: string;
}) {
  const db = getDb();
  const now = new Date();

  await db
    .update(paperBriefs)
    .set({
      mode: input.mode,
      generationStatus: input.generationStatus,
      title: input.title,
      titleTranslation: input.titleTranslation,
      researchProblem: input.researchProblem,
      methodGap: input.methodGap,
      coreInnovations: input.coreInnovations,
      methodSummary: input.methodSummary,
      datasetsTasks: input.datasetsTasks,
      keyResults: input.keyResults,
      limitations: input.limitations,
      worthReading: input.worthReading,
      worthReadingConfidence: input.worthReadingConfidence,
      worthReadingReason: input.worthReadingReason,
      oneSentenceTakeaway: input.oneSentenceTakeaway,
      summary: input.summary,
      summarySource: input.summarySource,
      whyDegraded: input.whyDegraded,
      knownLimits: input.knownLimits,
      missingCapabilities: input.missingCapabilities,
      canJudgeWorthReading: input.canJudgeWorthReading,
      userMessage: input.userMessage,
      evidenceSnippets: input.evidenceSnippets,
      usedPdfText: input.usedPdfText,
      usedAbstract: input.usedAbstract,
      warningFlags: input.warningFlags,
      modelName: input.modelName,
      modelProvider: input.modelProvider,
      promptVersion: input.promptVersion,
      errorType: null,
      errorMessage: null,
      completedAt: now,
      updatedAt: now
    })
    .where(eq(paperBriefs.id, input.briefId));

  await db
    .update(papers)
    .set({
      latestBriefId: input.briefId,
      briefMode: input.mode,
      briefGenerationStatus: input.generationStatus,
      updatedAt: now
    })
    .where(eq(papers.id, input.paperId));
}

export async function markBriefFailed(input: {
  briefId: string;
  paperId: string;
  errorType: string;
  errorMessage: string;
  retryCount: number;
}) {
  const db = getDb();
  const now = new Date();

  await db
    .update(paperBriefs)
    .set({
      generationStatus: "failed",
      errorType: input.errorType,
      errorMessage: sanitizeErrorMessage(input.errorMessage) ?? "Unknown brief generation error",
      retryCount: input.retryCount,
      completedAt: now,
      updatedAt: now
    })
    .where(eq(paperBriefs.id, input.briefId));

  await db
    .update(papers)
    .set({
      latestBriefId: input.briefId,
      briefGenerationStatus: "failed",
      updatedAt: now
    })
    .where(eq(papers.id, input.paperId));
}
