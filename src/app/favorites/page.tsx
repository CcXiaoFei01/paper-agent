import { NavigationLink as Link } from "@/components/navigation-link";

import { getAnonymousTokenFromRequestContext } from "@/server/papers/anonymous-user";
import { listFavoriteQueueSafe } from "@/server/papers/engagement";
import { formatPublishedDate, isValidDirectionTag } from "@/server/papers/presentation";

import styles from "./page.module.css";

export const dynamic = "force-dynamic";

type FavoritesPageProps = {
  searchParams?: Promise<{
    status?: string;
    sort?: string;
    direction?: string;
    favorite?: string;
  }>;
};

type QueueStatusFilter = "all" | "ready" | "todo";
type QueueSort = "recent" | "hot" | "published";

function formatFavoriteDate(date: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(date));
}

function formatBriefStatus(status: string) {
  switch (status) {
    case "completed":
      return "速览已生成";
    case "degraded":
      return "已有保守速览";
    case "processing":
      return "速览生成中";
    case "failed":
      return "速览生成失败";
    default:
      return "待生成速览";
  }
}

function isReadyStatus(status: string) {
  return status === "completed" || status === "degraded";
}

function getNormalizedStatusFilter(value: string | undefined): QueueStatusFilter {
  return value === "ready" || value === "todo" ? value : "all";
}

function getNormalizedSort(value: string | undefined): QueueSort {
  return value === "hot" || value === "published" ? value : "recent";
}

function buildFavoritesHref(input: {
  status?: QueueStatusFilter;
  sort?: QueueSort;
  direction?: string | null;
}) {
  const searchParams = new URLSearchParams();

  if (input.status && input.status !== "all") {
    searchParams.set("status", input.status);
  }

  if (input.sort && input.sort !== "recent") {
    searchParams.set("sort", input.sort);
  }

  if (input.direction) {
    searchParams.set("direction", input.direction);
  }

  const query = searchParams.toString();
  return query ? `/favorites?${query}` : "/favorites";
}

function getStatusFilterLabel(filter: QueueStatusFilter) {
  switch (filter) {
    case "ready":
      return "只看可直接速览";
    case "todo":
      return "只看待处理";
    default:
      return "全部收藏";
  }
}

function getSortLabel(sort: QueueSort) {
  switch (sort) {
    case "hot":
      return "按热度排序";
    case "published":
      return "按发布日期排序";
    default:
      return "按加入时间排序";
  }
}

function buildQueueFocusMessage(input: {
  total: number;
  todoCount: number;
  readyCount: number;
  primaryDirection: string;
  activeDirection: string | null;
  activeStatus: QueueStatusFilter;
}) {
  if (input.total === 0) {
    return "收藏还是空的，先从首页或搜索结果里挑出一篇值得继续判断的论文。";
  }

  if (input.activeStatus === "todo" && input.todoCount > 0) {
    return "这些论文还没有形成稳定阅读判断，适合优先补速览或重新确认是否值得深读。";
  }

  if (input.activeStatus === "ready" && input.readyCount > 0) {
    return "这些论文已经具备速览支持，现在更适合做比较阅读和精读决策。";
  }

  if (input.activeDirection) {
    return `当前正在查看 ${input.activeDirection} 方向的收藏，可以集中完成一轮同主题比较。`;
  }

  if (input.todoCount > 0) {
    return `收藏里还有 ${input.todoCount} 篇待处理论文，建议先清掉“还没做速览判断”的部分。`;
  }

  return `当前收藏最集中在 ${input.primaryDirection}，已经具备做专题化深入阅读的基础。`;
}

export default async function FavoritesPage({ searchParams }: FavoritesPageProps) {
  const resolvedSearchParams = (await searchParams) ?? {};
  const activeStatus = getNormalizedStatusFilter(resolvedSearchParams.status);
  const activeSort = getNormalizedSort(resolvedSearchParams.sort);
  const activeDirection = isValidDirectionTag(resolvedSearchParams.direction)
    ? resolvedSearchParams.direction
    : null;
  const anonToken = await getAnonymousTokenFromRequestContext();
  const favorites = await listFavoriteQueueSafe(anonToken);

  const directionCounts = favorites
    .flatMap((item) => item.directionTags)
    .filter((tag) => tag !== "other")
    .reduce<Map<string, number>>((acc, tag) => {
      acc.set(tag, (acc.get(tag) ?? 0) + 1);
      return acc;
    }, new Map());

  const directionOptions = [...directionCounts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .map(([direction]) => direction);

  const readyCount = favorites.filter((item) => isReadyStatus(item.briefGenerationStatus)).length;
  const todoCount = favorites.length - readyCount;
  const primaryDirection = directionOptions[0] ?? "待形成";

  const filteredFavorites = favorites
    .filter((item) => {
      if (activeStatus === "ready" && !isReadyStatus(item.briefGenerationStatus)) {
        return false;
      }

      if (activeStatus === "todo" && isReadyStatus(item.briefGenerationStatus)) {
        return false;
      }

      if (activeDirection && !item.directionTags.includes(activeDirection)) {
        return false;
      }

      return true;
    })
    .sort((left, right) => {
      if (activeSort === "hot") {
        return right.hotScore - left.hotScore || right.favoritedAt.localeCompare(left.favoritedAt);
      }

      if (activeSort === "published") {
        return (right.publishedAt ?? "").localeCompare(left.publishedAt ?? "") || right.hotScore - left.hotScore;
      }

      return right.favoritedAt.localeCompare(left.favoritedAt);
    });

  const focusMessage = buildQueueFocusMessage({
    total: favorites.length,
    todoCount,
    readyCount,
    primaryDirection,
    activeDirection,
    activeStatus
  });

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.topbar}>
          <div className={styles.headerCopy}>
            <p className={styles.eyebrow}>Favorites</p>
            <h1 className={styles.title}>收藏</h1>
            <p className={styles.subtitle}>
              这里是你准备继续判断、继续阅读的论文收藏区。
            </p>
          </div>

          <div className={styles.topbarActions}>
            <Link href="/" className={styles.navButton}>
              返回首页
            </Link>
            <Link href="/search?q=large%20language%20model" className={styles.navButtonSecondary}>
              继续搜索
            </Link>
          </div>
        </header>

        {resolvedSearchParams.favorite === "removed" ? (
          <div className={styles.flashMessage}>论文已取消收藏。</div>
        ) : null}

        <section className={styles.summaryGrid}>
          <div className={styles.summaryCard}>
            <span className={styles.summaryLabel}>收藏总数</span>
            <strong className={styles.summaryValue}>{favorites.length}</strong>
            <span className={styles.summaryMeta}>篇准备继续判断或继续阅读</span>
          </div>
          <div className={styles.summaryCard}>
            <span className={styles.summaryLabel}>待处理论文</span>
            <strong className={styles.summaryValue}>{todoCount}</strong>
            <span className={styles.summaryMeta}>篇还没有形成稳定速览判断</span>
          </div>
          <div className={styles.summaryCard}>
            <span className={styles.summaryLabel}>主要方向</span>
            <strong className={styles.summaryValue}>{primaryDirection}</strong>
            <span className={styles.summaryMeta}>当前收藏最集中的研究主题</span>
          </div>
        </section>

        {favorites.length > 0 ? (
          <section className={styles.listSection}>
            <div className={styles.listHeader}>
              <div className={styles.listTitleBlock}>
                <p className={styles.eyebrow}>Favorite Filters</p>
                <h2 className={styles.sectionTitle}>筛选你的收藏</h2>
                <p className={styles.listHint}>{focusMessage}</p>
              </div>
              <div className={styles.listMeta}>
                <span className={styles.metaPill}>{getStatusFilterLabel(activeStatus)}</span>
                <span className={styles.metaPill}>{getSortLabel(activeSort)}</span>
                <span className={styles.metaPill}>
                  {activeDirection ? `方向 ${activeDirection}` : "全部方向"}
                </span>
              </div>
            </div>

            <div className={styles.controlsGrid}>
              <div className={styles.controlGroup}>
                <span className={styles.controlLabel}>处理状态</span>
                <div className={styles.chipRow}>
                  {(["all", "todo", "ready"] as QueueStatusFilter[]).map((status) => (
                    <Link
                      key={status}
                      href={buildFavoritesHref({
                        status,
                        sort: activeSort,
                        direction: activeDirection
                      })}
                      className={status === activeStatus ? styles.filterChipActive : styles.filterChip}
                    >
                      {status === "all" ? "全部" : status === "todo" ? "待处理" : "可直接速览"}
                    </Link>
                  ))}
                </div>
              </div>

              <div className={styles.controlGroup}>
                <span className={styles.controlLabel}>研究方向</span>
                <div className={styles.chipRow}>
                  <Link
                    href={buildFavoritesHref({
                      status: activeStatus,
                      sort: activeSort,
                      direction: null
                    })}
                    className={activeDirection === null ? styles.filterChipActive : styles.filterChip}
                  >
                    全部方向
                  </Link>
                  {directionOptions.map((direction) => (
                    <Link
                      key={direction}
                      href={buildFavoritesHref({
                        status: activeStatus,
                        sort: activeSort,
                        direction
                      })}
                      className={activeDirection === direction ? styles.filterChipActive : styles.filterChip}
                    >
                      {direction}
                    </Link>
                  ))}
                </div>
              </div>

              <div className={styles.controlGroup}>
                <span className={styles.controlLabel}>排序方式</span>
                <div className={styles.chipRow}>
                  {(["recent", "hot", "published"] as QueueSort[]).map((sort) => (
                    <Link
                      key={sort}
                      href={buildFavoritesHref({
                        status: activeStatus,
                        sort,
                        direction: activeDirection
                      })}
                      className={sort === activeSort ? styles.filterChipActive : styles.filterChip}
                    >
                      {sort === "recent" ? "最近加入" : sort === "hot" ? "热度优先" : "最新发布"}
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            <div className={styles.resultBar}>
              <strong>当前结果 {filteredFavorites.length} 篇</strong>
              <span>
                优先建议：
                {activeStatus === "ready"
                  ? "直接比较速览，决定哪些论文进入真正精读。"
                  : activeStatus === "todo"
                    ? "先补速览或重新确认是否值得留在收藏里。"
                    : "先处理最近加入但还未完成判断的论文。"}
              </span>
            </div>

            {filteredFavorites.length > 0 ? (
              <div className={styles.list}>
                {filteredFavorites.map((item) => (
                  <article key={item.id} className={styles.card}>
                    <div className={styles.cardMain}>
                      <div className={styles.cardHeader}>
                        <div className={styles.cardTitleBlock}>
                          <strong className={styles.cardTitle}>{item.title}</strong>
                          <p className={styles.cardAuthors}>
                            {item.authors.slice(0, 4).join(", ") || "作者待同步"}
                          </p>
                        </div>
                        <span className={styles.statusChip}>{formatBriefStatus(item.briefGenerationStatus)}</span>
                      </div>

                      <div className={styles.tagList}>
                        {item.directionTags.map((tag) => (
                          <span key={`${item.id}-${tag}`} className={styles.tag}>
                            {tag}
                          </span>
                        ))}
                      </div>

                      <div className={styles.metaRow}>
                        <span>{item.primaryCategory ?? item.source}</span>
                        <span>发布日期 {formatPublishedDate(item.publishedAt)}</span>
                        <span>收藏时间 {formatFavoriteDate(item.favoritedAt)}</span>
                        <span>Hot {item.hotScore}</span>
                      </div>
                    </div>

                    <div className={styles.cardActions}>
                      <Link href={`/papers/${item.id}`} className={styles.primaryAction}>
                        打开详情页
                      </Link>
                      <form action={`/api/papers/${item.id}/favorite`} method="post" className={styles.inlineForm}>
                        <input
                          type="hidden"
                          name="redirectTo"
                          value={buildFavoritesHref({
                            status: activeStatus,
                            sort: activeSort,
                            direction: activeDirection
                          })}
                        />
                        <button type="submit" className={styles.secondaryAction}>
                          取消收藏
                        </button>
                      </form>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className={styles.filteredEmpty}>
                当前筛选条件下没有结果。你可以切回全部方向或查看全部收藏。
              </div>
            )}
          </section>
        ) : (
          <section className={styles.emptyState}>
            <div className={styles.emptyCopy}>
              <p className={styles.eyebrow}>Favorites Empty</p>
              <h2 className={styles.sectionTitle}>你的收藏还没有内容</h2>
              <p className={styles.subtitle}>
                先去今日推荐或搜索结果里打开论文详情，把值得继续看的论文加入收藏，它们就会出现在这里。
              </p>
            </div>

            <div className={styles.emptyActions}>
              <Link href="/" className={styles.primaryAction}>
                回到首页挑论文
              </Link>
              <Link href="/search?q=multimodal%20reasoning" className={styles.secondaryLink}>
                去搜索页看看
              </Link>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
