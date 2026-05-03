CREATE TYPE "public"."brief_generation_status" AS ENUM('pending', 'processing', 'completed', 'degraded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."brief_mode" AS ENUM('full_brief', 'degraded_brief');--> statement-breakpoint
CREATE TYPE "public"."event_name" AS ENUM('recommendation_impression', 'recommendation_click', 'search_submit', 'search_result_click', 'paper_detail_view', 'brief_helpful_vote', 'open_source_url', 'favorite_add', 'favorite_remove', 'resolve_link_submit', 'resolve_link_success', 'resolve_link_failed');--> statement-breakpoint
CREATE TYPE "public"."paper_source" AS ENUM('arxiv', 'openreview', 'manual');--> statement-breakpoint
CREATE TYPE "public"."source_content_type" AS ENUM('metadata', 'abstract', 'pdf_text');--> statement-breakpoint
CREATE TABLE "anonymous_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"anon_token" text NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"paper_id" uuid,
	"event_name" "event_name" NOT NULL,
	"page" text,
	"session_id" text,
	"payload_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "favorites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"paper_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paper_briefs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"paper_id" uuid NOT NULL,
	"mode" "brief_mode",
	"generation_status" "brief_generation_status" DEFAULT 'pending' NOT NULL,
	"language" text DEFAULT 'zh-CN' NOT NULL,
	"title" text NOT NULL,
	"research_problem" text,
	"method_gap" text,
	"core_innovations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"method_summary" text,
	"datasets_tasks" jsonb DEFAULT '{"items":[],"status":"extraction_failed"}'::jsonb NOT NULL,
	"key_results" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"limitations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"worth_reading" text,
	"worth_reading_confidence" text,
	"worth_reading_reason" text,
	"one_sentence_takeaway" text,
	"summary" text,
	"summary_source" text,
	"why_degraded" text,
	"known_limits" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"missing_capabilities" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"can_judge_worth_reading" boolean,
	"user_message" text,
	"evidence_snippets" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"used_pdf_text" boolean DEFAULT false NOT NULL,
	"used_abstract" boolean DEFAULT true NOT NULL,
	"warning_flags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"model_name" text,
	"model_provider" text,
	"prompt_version" text,
	"source_snapshot_hash" text,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"error_type" text,
	"error_message" text,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paper_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"paper_id" uuid NOT NULL,
	"source_type" "source_content_type" NOT NULL,
	"source_url" text NOT NULL,
	"content_hash" text,
	"raw_content" text,
	"normalized_content" text,
	"metadata_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"extractor_name" text,
	"extractor_version" text,
	"extraction_status" text DEFAULT 'pending' NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "papers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" "paper_source" NOT NULL,
	"source_paper_id" text NOT NULL,
	"title" text NOT NULL,
	"abstract" text,
	"authors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"published_at" timestamp with time zone,
	"source_url" text,
	"pdf_url" text,
	"primary_category" text,
	"direction_tags" text[] DEFAULT '{}' NOT NULL,
	"hot_score" integer DEFAULT 0 NOT NULL,
	"brief_mode" "brief_mode",
	"brief_generation_status" "brief_generation_status" DEFAULT 'pending' NOT NULL,
	"latest_brief_id" uuid,
	"ingested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_user_id_anonymous_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."anonymous_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_user_id_anonymous_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."anonymous_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_briefs" ADD CONSTRAINT "paper_briefs_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_sources" ADD CONSTRAINT "paper_sources_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "anonymous_users_anon_token_idx" ON "anonymous_users" USING btree ("anon_token");--> statement-breakpoint
CREATE INDEX "anonymous_users_last_seen_at_idx" ON "anonymous_users" USING btree ("last_seen_at");--> statement-breakpoint
CREATE INDEX "events_user_id_idx" ON "events" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "events_paper_id_idx" ON "events" USING btree ("paper_id");--> statement-breakpoint
CREATE INDEX "events_event_name_idx" ON "events" USING btree ("event_name");--> statement-breakpoint
CREATE INDEX "events_created_at_idx" ON "events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "events_event_name_created_at_idx" ON "events" USING btree ("event_name","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "favorites_user_id_paper_id_idx" ON "favorites" USING btree ("user_id","paper_id");--> statement-breakpoint
CREATE INDEX "favorites_paper_id_idx" ON "favorites" USING btree ("paper_id");--> statement-breakpoint
CREATE INDEX "favorites_created_at_idx" ON "favorites" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "paper_briefs_paper_id_idx" ON "paper_briefs" USING btree ("paper_id");--> statement-breakpoint
CREATE INDEX "paper_briefs_generation_status_idx" ON "paper_briefs" USING btree ("generation_status");--> statement-breakpoint
CREATE INDEX "paper_briefs_completed_at_idx" ON "paper_briefs" USING btree ("completed_at");--> statement-breakpoint
CREATE INDEX "paper_briefs_paper_created_at_idx" ON "paper_briefs" USING btree ("paper_id","created_at");--> statement-breakpoint
CREATE INDEX "paper_sources_paper_id_idx" ON "paper_sources" USING btree ("paper_id");--> statement-breakpoint
CREATE INDEX "paper_sources_paper_id_source_type_idx" ON "paper_sources" USING btree ("paper_id","source_type");--> statement-breakpoint
CREATE INDEX "paper_sources_extraction_status_idx" ON "paper_sources" USING btree ("extraction_status");--> statement-breakpoint
CREATE UNIQUE INDEX "papers_source_source_paper_id_idx" ON "papers" USING btree ("source","source_paper_id");--> statement-breakpoint
CREATE INDEX "papers_published_at_idx" ON "papers" USING btree ("published_at");--> statement-breakpoint
CREATE INDEX "papers_hot_score_idx" ON "papers" USING btree ("hot_score");--> statement-breakpoint
CREATE INDEX "papers_latest_brief_id_idx" ON "papers" USING btree ("latest_brief_id");