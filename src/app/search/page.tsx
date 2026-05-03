import { NavigationLink as Link } from "@/components/navigation-link";

import { formatPublishedDate } from "@/server/papers/presentation";
import { searchPaperCatalogSafe } from "@/server/papers/query-service";

export const dynamic = "force-dynamic";

type SearchPageProps = {
  searchParams?: Promise<{
    q?: string;
  }>;
};

function formatMatchType(matchType: string) {
  switch (matchType) {
    case "title":
      return "标题命中";
    case "abstract":
      return "摘要命中";
    case "author":
      return "作者命中";
    case "identifier":
      return "论文 ID 命中";
    case "category":
      return "分类命中";
    default:
      return "关键词命中";
  }
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const resolvedSearchParams = (await searchParams) ?? {};
  const query = resolvedSearchParams.q?.trim() ?? "";
  const results = query
    ? await searchPaperCatalogSafe({
        query,
        limit: 20
      })
    : [];

  return (
    <main
      style={{
        minHeight: "100vh",
        padding: "40px 20px 72px"
      }}
    >
      <section
        style={{
          maxWidth: 1040,
          margin: "0 auto",
          display: "grid",
          gap: 22
        }}
      >
        <Link href="/" style={{ color: "var(--accent)", fontSize: 14 }}>
          返回首页
        </Link>

        <section
          style={{
            background: "white",
            border: "1px solid var(--border)",
            borderRadius: 28,
            padding: 28,
            display: "grid",
            gap: 18
          }}
        >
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
              Paper Search
            </p>
            <h1
              style={{
                margin: 0,
                fontSize: "clamp(2.1rem, 5vw, 3.8rem)",
                lineHeight: 1.02
              }}
            >
              搜索论文标题、关键词、作者或 arXiv ID。
            </h1>
          </div>

          <form
            action="/search"
            method="get"
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr) auto",
              gap: 12
            }}
          >
            <input
              type="text"
              name="q"
              defaultValue={query}
              placeholder="例如 retrieval augmented generation、attention、2604.21927"
              style={{
                width: "100%",
                minWidth: 0,
                minHeight: 56,
                borderRadius: 18,
                border: "1px solid rgba(31, 27, 22, 0.12)",
                padding: "0 18px",
                fontSize: 16,
                background: "var(--panel-strong)",
                outline: "none"
              }}
            />
            <button
              type="submit"
              style={{
                minHeight: 56,
                borderRadius: 18,
                border: "none",
                padding: "0 22px",
                background: "var(--accent)",
                color: "white",
                fontSize: 15,
                cursor: "pointer"
              }}
            >
              搜索
            </button>
          </form>
        </section>

        <section
          style={{
            display: "grid",
            gap: 14
          }}
        >
          {query ? (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                alignItems: "baseline",
                flexWrap: "wrap"
              }}
            >
              <h2 style={{ margin: 0, fontSize: 24 }}>搜索结果</h2>
              <span style={{ color: "var(--muted)", fontSize: 14 }}>
                “{query}” 找到 {results.length} 条结果
              </span>
            </div>
          ) : null}

          {query && results.length > 0 ? (
            <div style={{ display: "grid", gap: 12 }}>
              {results.map((item) => (
                <Link
                  key={item.id}
                  href={`/papers/${item.id}`}
                  style={{
                    background: "white",
                    border: "1px solid var(--border)",
                    borderRadius: 22,
                    padding: 20,
                    display: "grid",
                    gap: 12,
                    boxShadow: "0 10px 24px rgba(31, 27, 22, 0.05)"
                  }}
                >
                  <div style={{ display: "grid", gap: 6 }}>
                    <strong style={{ fontSize: 20, lineHeight: 1.35 }}>{item.title}</strong>
                    <span style={{ color: "var(--muted)", fontSize: 14 }}>
                      {item.authors.slice(0, 4).join(", ") || "作者待同步"}
                    </span>
                  </div>

                  {item.abstractSnippet ? (
                    <p
                      style={{
                        margin: 0,
                        color: "var(--muted)",
                        lineHeight: 1.7,
                        fontSize: 15
                      }}
                    >
                      {item.abstractSnippet}
                    </p>
                  ) : null}

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <span
                      style={{
                        fontSize: 12,
                        color: "var(--accent)",
                        background: "var(--accent-soft)",
                        borderRadius: 999,
                        padding: "6px 10px"
                      }}
                    >
                      {formatMatchType(item.matchType)}
                    </span>
                    {item.directionTags.map((tag) => (
                      <span
                        key={`${item.id}-${tag}`}
                        style={{
                          fontSize: 12,
                          color: "var(--muted)",
                          background: "var(--panel)",
                          borderRadius: 999,
                          padding: "6px 10px",
                          border: "1px solid var(--border)"
                        }}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      color: "var(--muted)",
                      fontSize: 13,
                      flexWrap: "wrap"
                    }}
                  >
                    <span>{item.primaryCategory ?? item.source}</span>
                    <span>{formatPublishedDate(item.publishedAt)}</span>
                    <span>hot score: {item.hotScore}</span>
                  </div>
                </Link>
              ))}
            </div>
          ) : null}

          {query && results.length === 0 ? (
            <div
              style={{
                background: "white",
                border: "1px dashed var(--border)",
                borderRadius: 22,
                padding: 24,
                color: "var(--muted)",
                lineHeight: 1.7
              }}
            >
              暂时没有找到匹配论文。可以换一个英文关键词、论文标题里的短语，或先粘贴 arXiv 链接导入目标论文。
            </div>
          ) : null}

          {!query ? (
            <div
              style={{
                background: "white",
                border: "1px dashed var(--border)",
                borderRadius: 22,
                padding: 24,
                color: "var(--muted)",
                lineHeight: 1.7
              }}
            >
              输入关键词或论文标题后，会在本地论文库里搜索标题、摘要、作者、分类和 arXiv ID。
            </div>
          ) : null}
        </section>
      </section>
    </main>
  );
}
