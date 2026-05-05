import type { ReactNode } from "react";
import { notFound } from "next/navigation";

import { NavigationLink as Link } from "@/components/navigation-link";
import { getAnonymousTokenFromRequestContext } from "@/server/papers/anonymous-user";
import {
  getPaperExperienceStateSafe,
  recordPaperDetailViewSafe
} from "@/server/papers/engagement";
import { formatPublishedDate } from "@/server/papers/presentation";
import { getPaperDetailSafe } from "@/server/papers/query-service";
import { buildPaperQuiz } from "@/server/papers/quiz";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import { BriefGenerationControl } from "./brief-generation-control";
import { QuizPanel } from "./quiz-panel";

export const dynamic = "force-dynamic";

type PaperDetailPageProps = {
  params: Promise<{
    paperId: string;
  }>;
};

function t(value: string) {
  return value;
}

function formatBriefStatus(status: string, hasVisibleQuickVersion = false) {
  switch (status) {
    case "completed":
      return t("\u901f\u89c8\u5df2\u751f\u6210");
    case "degraded":
      return t("\u901f\u89c8\u5df2\u751f\u6210\uff08\u964d\u7ea7\uff09");
    case "processing":
      return hasVisibleQuickVersion
        ? t("\u5feb\u901f\u7248\u5df2\u51fa\uff0c\u5b8c\u6574\u7248\u751f\u6210\u4e2d")
        : t("\u6b63\u5728\u751f\u6210\u901f\u89c8");
    case "failed":
      return hasVisibleQuickVersion
        ? t("\u5feb\u901f\u7248\u5df2\u4fdd\u7559\uff0c\u5b8c\u6574\u7248\u5931\u8d25")
        : t("\u901f\u89c8\u751f\u6210\u5931\u8d25");
    default:
      return t("\u5c1a\u672a\u751f\u6210\u901f\u89c8");
  }
}

function hasBriefContent(
  brief:
    | {
        oneSentenceTakeaway: string | null;
        summary: string | null;
        researchProblem: string | null;
        methodSummary: string | null;
        coreInnovations: string[];
        keyResults: string[];
      }
    | null
) {
  if (!brief) {
    return false;
  }

  return Boolean(
    brief.oneSentenceTakeaway ||
      brief.summary ||
      brief.researchProblem ||
      brief.methodSummary ||
      brief.coreInnovations.length > 0 ||
      brief.keyResults.length > 0
  );
}

function formatDegradedReason(reason: string | null) {
  if (!reason) {
    return null;
  }

  const normalized = reason.trim();

  if (normalized.includes("full_brief must cover at least 2 distinct evidence fields")) {
    return t("\u8bc1\u636e\u8986\u76d6\u8fd8\u4e0d\u591f\u5b8c\u6574\uff0c\u6240\u4ee5\u5f53\u524d\u5c55\u793a\u7684\u662f\u964d\u7ea7\u7248\u901f\u89c8\u3002");
  }

  if (normalized.includes("full_brief requires pdf_text evidence for key_results")) {
    return t("\u5173\u952e\u7ed3\u679c\u7f3a\u5c11\u8db3\u591f\u6b63\u6587\u8bc1\u636e\uff0c\u6240\u4ee5\u5f53\u524d\u5c55\u793a\u7684\u662f\u964d\u7ea7\u7248\u901f\u89c8\u3002");
  }

  if (normalized.includes("full_brief must include at least 1 pdf_text evidence snippet")) {
    return t("\u6ca1\u6709\u63d0\u53d6\u5230\u7a33\u5b9a\u7684\u6b63\u6587\u8bc1\u636e\u7247\u6bb5\uff0c\u6240\u4ee5\u5f53\u524d\u5c55\u793a\u7684\u662f\u964d\u7ea7\u7248\u901f\u89c8\u3002");
  }

  return normalized;
}

function formatDatasetTaskValue(input: { items?: string[]; status?: string } | null | undefined) {
  if (!input) {
    return t("\u6682\u65e0\u8865\u5145\u4fe1\u606f\u3002");
  }

  if (input.items && input.items.length > 0) {
    return input.items.join("\u3001");
  }

  switch (input.status) {
    case "not_applicable":
      return t("\u8fd9\u7bc7\u8bba\u6587\u5e76\u4e0d\u662f\u4ee5\u6570\u636e\u96c6\u6216 benchmark \u4e3a\u4e3b\u3002");
    case "extraction_failed":
      return t("\u6682\u65f6\u6ca1\u80fd\u7a33\u5b9a\u63d0\u53d6\u5230\u6570\u636e\u96c6\u4e0e\u4efb\u52a1\u4fe1\u606f\u3002");
    default:
      return t("\u6682\u65e0\u6570\u636e\u96c6\u4e0e\u4efb\u52a1\u4fe1\u606f\u3002");
  }
}

function formatWarningFlag(flag: string) {
  switch (flag) {
    case "insufficient_evidence":
      return t("\u8bc1\u636e\u4e0d\u8db3");
    case "abstract_only":
      return t("\u4e3b\u8981\u4f9d\u8d56\u6458\u8981");
    case "missing_key_results":
      return t("\u5173\u952e\u7ed3\u679c\u7f3a\u5931");
    case "no_experiment_section":
      return t("\u672a\u8bc6\u522b\u5b9e\u9a8c\u90e8\u5206");
    case "no_method_section":
      return t("\u672a\u8bc6\u522b\u65b9\u6cd5\u90e8\u5206");
    case "low_text_quality":
      return t("\u6b63\u6587\u8d28\u91cf\u8f83\u4f4e");
    case "pdf_extraction_failed":
      return t("PDF \u63d0\u53d6\u5931\u8d25");
    default:
      return flag;
  }
}

function formatMissingCapability(value: string) {
  switch (value) {
    case "pdf_evidence":
      return t("\u7f3a\u5c11\u7a33\u5b9a\u7684\u6b63\u6587\u8bc1\u636e");
    case "experiment_evidence":
      return t("\u7f3a\u5c11\u5b9e\u9a8c\u7ed3\u679c\u8bc1\u636e");
    case "full_reading_judgement":
      return t("\u6682\u65f6\u65e0\u6cd5\u7ed9\u51fa\u66f4\u7a33\u5b9a\u7684\u7cbe\u8bfb\u5224\u65ad");
    default:
      return value;
  }
}

function Surface(props: { title?: string; children: ReactNode }) {
  return (
    <section
      style={{
        background: "white",
        border: "1px solid var(--border)",
        borderRadius: 28,
        padding: 28,
        display: "grid",
        gap: 16
      }}
    >
      {props.title ? (
        <h2
          style={{
            margin: 0,
            fontSize: 24
          }}
        >
          {props.title}
        </h2>
      ) : null}
      {props.children}
    </section>
  );
}

function MetaItem(props: { label: string; value: string }) {
  return (
    <div
      style={{
        borderRadius: 18,
        padding: 16,
        background: "var(--panel)",
        border: "1px solid var(--border)"
      }}
    >
      <div style={{ color: "var(--muted)", fontSize: 12, marginBottom: 6 }}>{props.label}</div>
      <strong>{props.value}</strong>
    </div>
  );
}

function ArticleSection(props: { title: string; children: ReactNode; muted?: boolean }) {
  return (
    <section
      style={{
        display: "grid",
        gap: 8,
        paddingBottom: 16,
        borderBottom: "1px solid var(--border)"
      }}
    >
      <h3 style={{ margin: 0, fontSize: 20 }}>{props.title}</h3>
      <div
        style={{
          color: props.muted ? "var(--muted)" : "var(--text)",
          lineHeight: 1.75,
          fontSize: 16
        }}
      >
        {props.children}
      </div>
    </section>
  );
}

function BulletList(props: { items: string[]; emptyText: string }) {
  if (props.items.length === 0) {
    return <p style={{ margin: 0 }}>{props.emptyText}</p>;
  }

  return (
    <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>
      {props.items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function SecondaryBlock(props: { title: string; children: ReactNode }) {
  return (
    <div
      style={{
        borderRadius: 18,
        padding: 16,
        background: "var(--panel)",
        border: "1px solid var(--border)",
        display: "grid",
        gap: 8
      }}
    >
      <strong style={{ fontSize: 16 }}>{props.title}</strong>
      <div style={{ color: "var(--muted)", lineHeight: 1.75 }}>{props.children}</div>
    </div>
  );
}

export default async function PaperDetailPage({ params }: PaperDetailPageProps) {
  const { paperId } = await params;
  const [anonToken, paper] = await Promise.all([
    getAnonymousTokenFromRequestContext(),
    getPaperDetailSafe(paperId)
  ]);

  if (!paper) {
    notFound();
  }

  const paperExperiencePromise = getPaperExperienceStateSafe(anonToken, paperId);
  void recordPaperDetailViewSafe(anonToken, paperId);
  const paperExperience = await paperExperiencePromise;
  const latestBrief = paper.latestBrief;
  const hasVisibleBrief = hasBriefContent(latestBrief);
  const latestBriefStatus = latestBrief?.generationStatus ?? null;
  const canShowBrief =
    Boolean(latestBrief) &&
    (latestBriefStatus === "completed" ||
      latestBriefStatus === "degraded" ||
      ((latestBriefStatus === "processing" || latestBriefStatus === "failed") &&
        hasVisibleBrief));
  const degradedReason = latestBrief ? formatDegradedReason(latestBrief.whyDegraded) : null;
  const paperQuiz = buildPaperQuiz(paper);
  const directionTags = paper.directionTags ?? [];

  return (
    <main
      style={{
        minHeight: "100vh",
        padding: "40px 20px 72px"
      }}
    >
      <section
        style={{
          maxWidth: 1120,
          margin: "0 auto",
          display: "grid",
          gap: 20
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
            alignItems: "center"
          }}
        >
          <div
            style={{
              display: "flex",
              gap: 12,
              flexWrap: "wrap",
              alignItems: "center"
            }}
          >
            <Link href="/" style={{ color: "var(--accent)", fontSize: 14 }}>
              {t("\u8fd4\u56de\u9996\u9875")}
            </Link>
            <Link href="/favorites" style={{ color: "var(--muted)", fontSize: 14 }}>
              {t("\u6253\u5f00\u6536\u85cf")}
            </Link>
          </div>

          {paper.sourceUrl ? (
            <a
              href={paper.sourceUrl}
              target="_blank"
              rel="noreferrer"
              style={{
                padding: "10px 14px",
                borderRadius: 999,
                background: "var(--accent)",
                color: "white",
                fontSize: 14
              }}
            >
              {t("\u6253\u5f00\u8bba\u6587\u6765\u6e90")}
            </a>
          ) : null}
        </div>

        <Surface>
          <div style={{ display: "grid", gap: 10 }}>
            <p
              style={{
                margin: 0,
                color: "var(--accent)",
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                fontSize: 12
              }}
            >
              Paper Detail
            </p>
            <h1
              style={{
                margin: 0,
                fontSize: "clamp(2rem, 5vw, 3.4rem)",
                lineHeight: 1.08
              }}
            >
              {paper.title}
            </h1>
            <p style={{ margin: 0, color: "var(--muted)", lineHeight: 1.7 }}>
              {paper.authors.join(", ") || t("\u4f5c\u8005\u4fe1\u606f\u6682\u7f3a")}
            </p>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {directionTags.map((tag) => (
              <span
                key={tag}
                style={{
                  fontSize: 12,
                  color: "var(--accent)",
                  background: "var(--accent-soft)",
                  borderRadius: 999,
                  padding: "6px 10px"
                }}
              >
                {tag}
              </span>
            ))}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: paper.pdfUrl ? "repeat(3, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))",
              gap: 10
            }}
          >
            <BriefGenerationControl
              paperId={paper.id}
              briefGenerationStatus={paper.briefGenerationStatus}
              hasVisibleBrief={hasVisibleBrief}
            />

            {paper.pdfUrl ? (
              <a
                href={paper.pdfUrl}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: "inline-flex",
                  justifyContent: "center",
                  alignItems: "center",
                  width: "100%",
                  padding: "12px 14px",
                  borderRadius: 16,
                  background: "var(--accent-soft)",
                  color: "var(--accent)",
                  border: "1px solid rgba(90, 109, 95, 0.12)",
                  fontSize: 14
                }}
              >
                {t("\u6253\u5f00 PDF")}
              </a>
            ) : null}

            <form action={`/api/papers/${paper.id}/favorite`} method="post" style={{ margin: 0 }}>
              <input type="hidden" name="redirectTo" value={`/papers/${paper.id}`} />
              <PendingSubmitButton
                type="submit"
                pendingText={paperExperience.isFavorited ? t("\u6b63\u5728\u79fb\u51fa...") : t("\u6b63\u5728\u6536\u85cf...")}
                style={{
                  width: "100%",
                  padding: "12px 14px",
                  borderRadius: 16,
                  border: "1px solid var(--border)",
                  background: paperExperience.isFavorited ? "rgba(150, 86, 107, 0.08)" : "white",
                  color: paperExperience.isFavorited ? "var(--favorite)" : "var(--accent)",
                  fontSize: 14,
                  cursor: "pointer"
                }}
                pendingStyle={{
                  opacity: 0.78
                }}
              >
                {paperExperience.isFavorited ? t("\u53d6\u6d88\u6536\u85cf") : t("\u6536\u85cf")}
              </PendingSubmitButton>
            </form>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: 12
            }}
          >
            <MetaItem label={t("\u53d1\u5e03\u65e5\u671f")} value={formatPublishedDate(paper.publishedAt)} />
            <MetaItem label={t("\u5206\u7c7b")} value={paper.primaryCategory ?? paper.source} />
            <MetaItem label={t("\u70ed\u5ea6\u5206")} value={paper.hotScore != null ? String(paper.hotScore) : "-"} />
            <MetaItem
              label={t("\u901f\u89c8\u72b6\u6001")}
              value={formatBriefStatus(paper.briefGenerationStatus, hasVisibleBrief)}
            />
          </div>
        </Surface>

        <Surface title={t("\u6458\u8981")}>
          <p
            style={{
              margin: 0,
              color: "var(--muted)",
              fontSize: 15,
              lineHeight: 1.78,
              whiteSpace: "pre-wrap"
            }}
          >
            {paper.abstract || t("\u6682\u65e0\u6458\u8981")}
          </p>
        </Surface>

        <Surface title={t("\u7ed3\u6784\u5316\u901f\u89c8")}>
          {latestBrief && canShowBrief ? (
            <div style={{ display: "grid", gap: 16 }}>
              {latestBrief.generationStatus === "processing" ? (
                <SecondaryBlock title={t("\u5feb\u901f\u7248\u901f\u89c8")}>
                  <p style={{ margin: 0 }}>
                    {t("\u5f53\u524d\u5148\u663e\u793a\u7684\u662f\u57fa\u4e8e\u6458\u8981\u751f\u6210\u7684\u5feb\u901f\u7248\uff0c\u540e\u53f0\u4ecd\u5728\u7ee7\u7eed\u751f\u6210\u5b8c\u6574\u7248\uff0c\u5b8c\u6210\u540e\u4f1a\u81ea\u52a8\u66ff\u6362\u5f53\u524d\u5185\u5bb9\u3002")}
                  </p>
                </SecondaryBlock>
              ) : null}

              {latestBrief.generationStatus === "failed" && hasVisibleBrief ? (
                <SecondaryBlock title={t("\u5b8c\u6574\u7248\u672a\u5b8c\u6210")}>
                  <p style={{ margin: 0 }}>
                    {latestBrief.errorMessage
                      ? `${t("\u5f53\u524d\u4fdd\u7559\u7684\u662f\u4e0a\u4e00\u7248\u5feb\u901f\u901f\u89c8\u3002\u5b8c\u6574\u7248\u751f\u6210\u65f6\u51fa\u73b0\u4e86\u95ee\u9898\uff1a")}${latestBrief.errorMessage}`
                      : t("\u5f53\u524d\u4fdd\u7559\u7684\u662f\u5feb\u901f\u7248\u901f\u89c8\uff0c\u53ef\u4ee5\u518d\u8bd5\u4e00\u6b21\u751f\u6210\u5b8c\u6574\u7248\u3002")}
                  </p>
                </SecondaryBlock>
              ) : null}

              <ArticleSection
                title={t("\u4e00\u53e5\u8bdd\u603b\u7ed3")}
                muted={!latestBrief.oneSentenceTakeaway && !latestBrief.summary}
              >
                <p style={{ margin: 0 }}>
                  {latestBrief.oneSentenceTakeaway ?? latestBrief.summary ?? t("\u6682\u65e0\u901f\u89c8\u5185\u5bb9\u3002")}
                </p>
              </ArticleSection>

              <ArticleSection title={t("\u4e2d\u6587\u9898\u76ee")} muted={!latestBrief.titleTranslation}>
                <p style={{ margin: 0 }}>{latestBrief.titleTranslation ?? t("\u6682\u65e0\u4e2d\u6587\u9898\u76ee\u3002")}</p>
              </ArticleSection>

              <ArticleSection title={t("\u7814\u7a76\u95ee\u9898")} muted={!latestBrief.researchProblem}>
                <p style={{ margin: 0 }}>{latestBrief.researchProblem ?? t("\u6682\u65e0\u7814\u7a76\u95ee\u9898\u63d0\u70bc\u3002")}</p>
              </ArticleSection>

              <ArticleSection title={t("\u65b9\u6cd5\u6982\u8ff0")} muted={!latestBrief.methodSummary}>
                <p style={{ margin: 0 }}>{latestBrief.methodSummary ?? t("\u6682\u65e0\u65b9\u6cd5\u6982\u8ff0\u3002")}</p>
              </ArticleSection>

              <ArticleSection title={t("\u6838\u5fc3\u521b\u65b0\u70b9")} muted={latestBrief.coreInnovations.length === 0}>
                <BulletList items={latestBrief.coreInnovations} emptyText={t("\u6682\u65e0\u6838\u5fc3\u521b\u65b0\u70b9\u63d0\u70bc\u3002")} />
              </ArticleSection>

              <ArticleSection title={t("\u5173\u952e\u7ed3\u679c")} muted={latestBrief.keyResults.length === 0}>
                <BulletList items={latestBrief.keyResults} emptyText={t("\u6682\u65e0\u5173\u952e\u7ed3\u679c\u63d0\u70bc\u3002")} />
              </ArticleSection>

              <ArticleSection
                title={t("\u662f\u5426\u503c\u5f97\u7cbe\u8bfb")}
                muted={!latestBrief.worthReading && !latestBrief.worthReadingReason}
              >
                <p style={{ margin: 0 }}>
                  {latestBrief.worthReadingReason ??
                    (latestBrief.worthReading
                      ? `${t("\u5efa\u8bae\uff1a")}${
                          latestBrief.worthReading === "yes"
                            ? t("\u503c\u5f97\u7ee7\u7eed\u7cbe\u8bfb")
                            : t("\u53ef\u6682\u7f13\u7cbe\u8bfb")
                        }`
                      : t("\u6682\u65e0\u7cbe\u8bfb\u5efa\u8bae\u3002"))}
                </p>
              </ArticleSection>

              {degradedReason ? (
                <SecondaryBlock title={t("\u8865\u5145\u8bf4\u660e")}>
                  <p style={{ margin: 0 }}>{degradedReason}</p>
                </SecondaryBlock>
              ) : null}

              <details
                style={{
                  borderRadius: 22,
                  border: "1px solid var(--border)",
                  background: "white",
                  overflow: "hidden"
                }}
              >
                <summary
                  style={{
                    cursor: "pointer",
                    listStyle: "none",
                    padding: "18px 20px",
                    fontSize: 16,
                    fontWeight: 600,
                    borderBottom: "1px solid var(--border)"
                  }}
                >
                  {t("\u5c55\u5f00\u8865\u5145\u4fe1\u606f")}
                </summary>

                <div style={{ display: "grid", gap: 14, padding: 20 }}>
                  <SecondaryBlock title={t("\u6570\u636e\u96c6\u4e0e\u4efb\u52a1")}>
                    <p style={{ margin: 0 }}>{formatDatasetTaskValue(latestBrief.datasetsTasks)}</p>
                  </SecondaryBlock>

                  {latestBrief.missingCapabilities && latestBrief.missingCapabilities.length > 0 ? (
                    <SecondaryBlock title={t("\u5f53\u524d\u7f3a\u5931\u80fd\u529b")}>
                      <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>
                        {latestBrief.missingCapabilities.map((item) => (
                          <li key={item}>{formatMissingCapability(item)}</li>
                        ))}
                      </ul>
                    </SecondaryBlock>
                  ) : null}

                  {latestBrief.warningFlags && latestBrief.warningFlags.length > 0 ? (
                    <SecondaryBlock title={t("\u98ce\u9669\u63d0\u793a")}>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        {latestBrief.warningFlags.map((flag) => (
                          <span
                            key={flag}
                            style={{
                              fontSize: 12,
                              color: "var(--muted)",
                              background: "white",
                              borderRadius: 999,
                              padding: "6px 10px",
                              border: "1px solid var(--border)"
                            }}
                          >
                            {formatWarningFlag(flag)}
                          </span>
                        ))}
                      </div>
                    </SecondaryBlock>
                  ) : null}

                  {latestBrief.evidenceSnippets && latestBrief.evidenceSnippets.length > 0 ? (
                    <SecondaryBlock title={t("\u8bc1\u636e\u7247\u6bb5")}>
                      <div style={{ display: "grid", gap: 10 }}>
                        {latestBrief.evidenceSnippets.slice(0, 3).map((snippet, index) => (
                          <div
                            key={`${snippet.field}-${index}`}
                            style={{
                              borderRadius: 14,
                              padding: 14,
                              background: "white",
                              border: "1px solid var(--border)",
                              display: "grid",
                              gap: 6
                            }}
                          >
                            <div style={{ fontSize: 12, color: "var(--muted)" }}>
                              {snippet.field}
                              {snippet.section ? ` / ${snippet.section}` : ""}
                              {typeof snippet.pageHint === "number" ? ` / p.${snippet.pageHint}` : ""}
                            </div>
                            <div style={{ lineHeight: 1.75 }}>{snippet.quote}</div>
                          </div>
                        ))}
                      </div>
                    </SecondaryBlock>
                  ) : null}
                </div>
              </details>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                  padding: "14px 16px",
                  borderRadius: 20,
                  background: "var(--panel)",
                  border: "1px solid var(--border)"
                }}
              >
                <div style={{ display: "grid", gap: 4 }}>
                  <strong style={{ fontSize: 15 }}>{t("\u7cbe\u8bfb\u5165\u53e3")}</strong>
                  <span style={{ color: "var(--muted)", fontSize: 14, lineHeight: 1.6 }}>
                    {t("\u5148\u4fdd\u7559\u5165\u53e3\uff0c\u540e\u7eed\u4f1a\u63a5\u5165\u66f4\u5b8c\u6574\u7684\u7cbe\u8bfb\u9605\u8bfb\u6d41\u3002")}
                  </span>
                </div>

                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  style={{
                    padding: "10px 16px",
                    borderRadius: 999,
                    border: "1px solid rgba(61, 91, 124, 0.14)",
                    background: "var(--accent)",
                    color: "white",
                    fontSize: 14,
                    fontWeight: 600,
                    opacity: 0.65,
                    cursor: "not-allowed"
                  }}
                >
                  {t("\u8fdb\u5165\u7cbe\u8bfb")}
                </button>
              </div>
            </div>
          ) : (
            <div
              style={{
                padding: 18,
                borderRadius: 20,
                background: "var(--panel)",
                border: "1px dashed var(--border)",
                color: "var(--muted)",
                lineHeight: 1.7
              }}
            >
              {t("\u8fd8\u6ca1\u6709\u751f\u6210\u7ed3\u6784\u5316\u901f\u89c8\u3002\u4f60\u53ef\u4ee5\u4f7f\u7528\u4e0a\u65b9\u6309\u94ae\u5148\u751f\u6210\u901f\u89c8\u3002")}
            </div>
          )}
        </Surface>

        {paperQuiz.questions.length > 0 ? (
          <Surface title={t("\u7406\u89e3\u5c0f\u6d4b")}>
            <QuizPanel paperId={paper.id} quiz={paperQuiz} />
          </Surface>
        ) : null}
      </section>
    </main>
  );
}
