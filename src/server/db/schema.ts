import {
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  index
} from "drizzle-orm/pg-core";

export const paperSourceEnum = pgEnum("paper_source", [
  "arxiv",
  "openreview",
  "manual"
]);

export const briefModeEnum = pgEnum("brief_mode", [
  "full_brief",
  "degraded_brief"
]);

export const briefGenerationStatusEnum = pgEnum("brief_generation_status", [
  "pending",
  "processing",
  "completed",
  "degraded",
  "failed"
]);

export const sourceContentTypeEnum = pgEnum("source_content_type", [
  "metadata",
  "abstract",
  "pdf_text"
]);

export const eventNameEnum = pgEnum("event_name", [
  "recommendation_impression",
  "recommendation_click",
  "search_submit",
  "search_result_click",
  "paper_detail_view",
  "brief_helpful_vote",
  "open_source_url",
  "favorite_add",
  "favorite_remove",
  "quiz_completed",
  "quiz_skipped",
  "resolve_link_submit",
  "resolve_link_success",
  "resolve_link_failed"
]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
};

export const anonymousUsers = pgTable(
  "anonymous_users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    anonToken: text("anon_token").notNull(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
    ...timestamps
  },
  (table) => ({
    anonTokenIdx: uniqueIndex("anonymous_users_anon_token_idx").on(table.anonToken),
    lastSeenAtIdx: index("anonymous_users_last_seen_at_idx").on(table.lastSeenAt)
  })
);

export const papers = pgTable(
  "papers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    source: paperSourceEnum("source").notNull(),
    sourcePaperId: text("source_paper_id").notNull(),
    title: text("title").notNull(),
    abstract: text("abstract"),
    authors: jsonb("authors").$type<string[]>().default([]).notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    sourceUrl: text("source_url"),
    pdfUrl: text("pdf_url"),
    primaryCategory: text("primary_category"),
    directionTags: text("direction_tags")
      .array()
      .default([])
      .notNull(),
    hotScore: integer("hot_score").default(0).notNull(),
    briefMode: briefModeEnum("brief_mode"),
    briefGenerationStatus: briefGenerationStatusEnum("brief_generation_status")
      .default("pending")
      .notNull(),
    latestBriefId: uuid("latest_brief_id"),
    ingestedAt: timestamp("ingested_at", { withTimezone: true }).defaultNow().notNull(),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }).defaultNow().notNull(),
    ...timestamps
  },
  (table) => ({
    sourcePaperIdx: uniqueIndex("papers_source_source_paper_id_idx").on(
      table.source,
      table.sourcePaperId
    ),
    publishedAtIdx: index("papers_published_at_idx").on(table.publishedAt),
    hotScoreIdx: index("papers_hot_score_idx").on(table.hotScore),
    latestBriefIdx: index("papers_latest_brief_id_idx").on(table.latestBriefId)
  })
);

export const paperBriefs = pgTable(
  "paper_briefs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    paperId: uuid("paper_id")
      .references(() => papers.id, { onDelete: "cascade" })
      .notNull(),
    mode: briefModeEnum("mode"),
    generationStatus: briefGenerationStatusEnum("generation_status")
      .default("pending")
      .notNull(),
    language: text("language").default("zh-CN").notNull(),
    title: text("title").notNull(),
    titleTranslation: text("title_translation"),
    researchProblem: text("research_problem"),
    methodGap: text("method_gap"),
    coreInnovations: jsonb("core_innovations").$type<string[]>().default([]).notNull(),
    methodSummary: text("method_summary"),
    datasetsTasks: jsonb("datasets_tasks")
      .$type<{ items: string[]; status: "found" | "not_applicable" | "extraction_failed" }>()
      .default({ items: [], status: "extraction_failed" })
      .notNull(),
    keyResults: jsonb("key_results").$type<string[]>().default([]).notNull(),
    limitations: jsonb("limitations").$type<string[]>().default([]).notNull(),
    worthReading: text("worth_reading"),
    worthReadingConfidence: text("worth_reading_confidence"),
    worthReadingReason: text("worth_reading_reason"),
    oneSentenceTakeaway: text("one_sentence_takeaway"),
    summary: text("summary"),
    summarySource: text("summary_source"),
    whyDegraded: text("why_degraded"),
    knownLimits: jsonb("known_limits").$type<string[]>().default([]).notNull(),
    missingCapabilities: jsonb("missing_capabilities").$type<string[]>().default([]).notNull(),
    canJudgeWorthReading: boolean("can_judge_worth_reading"),
    userMessage: text("user_message"),
    evidenceSnippets: jsonb("evidence_snippets")
      .$type<
        Array<{
          field: string;
          section: string;
          quote: string;
          sourceType: "pdf_text" | "abstract";
          pageHint?: number;
          confidence: "high" | "medium" | "low";
        }>
      >()
      .default([])
      .notNull(),
    usedPdfText: boolean("used_pdf_text").default(false).notNull(),
    usedAbstract: boolean("used_abstract").default(true).notNull(),
    warningFlags: jsonb("warning_flags").$type<string[]>().default([]).notNull(),
    modelName: text("model_name"),
    modelProvider: text("model_provider"),
    promptVersion: text("prompt_version"),
    sourceSnapshotHash: text("source_snapshot_hash"),
    retryCount: integer("retry_count").default(0).notNull(),
    errorType: text("error_type"),
    errorMessage: text("error_message"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    ...timestamps
  },
  (table) => ({
    paperIdIdx: index("paper_briefs_paper_id_idx").on(table.paperId),
    statusIdx: index("paper_briefs_generation_status_idx").on(table.generationStatus),
    completedAtIdx: index("paper_briefs_completed_at_idx").on(table.completedAt),
    paperCreatedAtIdx: index("paper_briefs_paper_created_at_idx").on(
      table.paperId,
      table.createdAt
    )
  })
);

export const paperSources = pgTable(
  "paper_sources",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    paperId: uuid("paper_id")
      .references(() => papers.id, { onDelete: "cascade" })
      .notNull(),
    sourceType: sourceContentTypeEnum("source_type").notNull(),
    sourceUrl: text("source_url").notNull(),
    contentHash: text("content_hash"),
    rawContent: text("raw_content"),
    normalizedContent: text("normalized_content"),
    metadataJson: jsonb("metadata_json").$type<Record<string, unknown>>().default({}).notNull(),
    extractorName: text("extractor_name"),
    extractorVersion: text("extractor_version"),
    extractionStatus: text("extraction_status").default("pending").notNull(),
    errorMessage: text("error_message"),
    ...timestamps
  },
  (table) => ({
    paperIdIdx: index("paper_sources_paper_id_idx").on(table.paperId),
    paperTypeUniqueIdx: uniqueIndex("paper_sources_paper_id_source_type_unique_idx").on(
      table.paperId,
      table.sourceType
    ),
    paperTypeIdx: index("paper_sources_paper_id_source_type_idx").on(
      table.paperId,
      table.sourceType
    ),
    extractionStatusIdx: index("paper_sources_extraction_status_idx").on(
      table.extractionStatus
    )
  })
);

export const favorites = pgTable(
  "favorites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => anonymousUsers.id, { onDelete: "cascade" })
      .notNull(),
    paperId: uuid("paper_id")
      .references(() => papers.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => ({
    userPaperIdx: uniqueIndex("favorites_user_id_paper_id_idx").on(
      table.userId,
      table.paperId
    ),
    paperIdx: index("favorites_paper_id_idx").on(table.paperId),
    createdAtIdx: index("favorites_created_at_idx").on(table.createdAt)
  })
);

export const events = pgTable(
  "events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => anonymousUsers.id, {
      onDelete: "set null"
    }),
    paperId: uuid("paper_id").references(() => papers.id, {
      onDelete: "set null"
    }),
    eventName: eventNameEnum("event_name").notNull(),
    page: text("page"),
    sessionId: text("session_id"),
    payloadJson: jsonb("payload_json").$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => ({
    userIdx: index("events_user_id_idx").on(table.userId),
    paperIdx: index("events_paper_id_idx").on(table.paperId),
    eventNameIdx: index("events_event_name_idx").on(table.eventName),
    createdAtIdx: index("events_created_at_idx").on(table.createdAt),
    eventNameCreatedAtIdx: index("events_event_name_created_at_idx").on(
      table.eventName,
      table.createdAt
    )
  })
);

export const tables = {
  anonymousUsers,
  papers,
  paperBriefs,
  paperSources,
  favorites,
  events
};
