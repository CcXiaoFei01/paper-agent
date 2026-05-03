import { NavigationLink as Link } from "@/components/navigation-link";

import { getAnonymousTokenFromRequestContext } from "@/server/papers/anonymous-user";
import { getHomeDashboardSafe } from "@/server/papers/engagement";
import { formatPublishedDate, isValidDirectionTag } from "@/server/papers/presentation";
import {
  countRecommendationPoolSafe,
  listRecommendationsSafe
} from "@/server/papers/query-service";
import {
  DIRECTION_TAGS,
  type DailyTaskProgress,
  type RecommendationItem
} from "@/server/papers/types";

import { HomeSearchForm } from "./home-search-form";
import styles from "./page.module.css";

export const dynamic = "force-dynamic";

type HomePageProps = {
  searchParams?: Promise<{
    direction?: string;
    page?: string;
  }>;
};

type TaskDefinition = {
  label: string;
  helper: string;
  value: number;
  goal: number;
};

const RECOMMENDATION_PAGE_SIZE = 5;
const RECOMMENDATION_DAYS_WINDOW = 30;

function clampProgress(value: number, goal: number) {
  if (goal <= 0) {
    return 0;
  }

  return Math.min(100, Math.round((Math.min(value, goal) / goal) * 100));
}

function buildTaskDefinitions(tasks: DailyTaskProgress): TaskDefinition[] {
  return [
    {
      label: "浏览今日速览",
      helper: "先筛出今天最值得继续看的论文",
      value: tasks.viewedBriefs,
      goal: tasks.viewedBriefGoal
    },
    {
      label: "收藏 1 篇论文",
      helper: "把今天最值得继续跟进的论文先收藏起来",
      value: tasks.favoritesAdded,
      goal: tasks.favoritesGoal
    },
    {
      label: "完成理解检查",
      helper: "用 1 次小测确认自己真正抓住了重点",
      value: tasks.quizzesCompleted,
      goal: tasks.quizzesGoal
    }
  ];
}

function getOverallProgress(tasks: DailyTaskProgress) {
  const items = buildTaskDefinitions(tasks);

  return Math.round(
    items.reduce((sum, item) => sum + clampProgress(item.value, item.goal), 0) / items.length
  );
}

function getCompletedTaskCount(tasks: DailyTaskProgress) {
  return buildTaskDefinitions(tasks).filter((item) => item.value >= item.goal).length;
}

function normalizePage(value: string | undefined) {
  const parsed = Number.parseInt(value ?? "", 10);

  if (!Number.isFinite(parsed) || parsed < 1) {
    return 1;
  }

  return parsed;
}

function buildHomeHref(input: {
  direction?: string | null;
  page?: number;
}) {
  const searchParams = new URLSearchParams();

  if (input.direction) {
    searchParams.set("direction", input.direction);
  }

  if (input.page && input.page > 1) {
    searchParams.set("page", String(input.page));
  }

  const query = searchParams.toString();
  return query ? `/?${query}` : "/";
}

function formatMissionDate() {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "short"
  }).format(new Date());
}

function formatRecency(date: string | null) {
  if (!date) {
    return "时间待同步";
  }

  const publishedAt = new Date(date).getTime();
  const diffDays = Math.max(0, Math.floor((Date.now() - publishedAt) / (1000 * 60 * 60 * 24)));

  if (diffDays === 0) {
    return "今天更新";
  }

  if (diffDays === 1) {
    return "1 天内";
  }

  if (diffDays < 7) {
    return `${diffDays} 天前`;
  }

  return formatPublishedDate(date);
}

function buildRecommendationReasons(item: RecommendationItem, activeDirection: string | null) {
  const reasons: string[] = [];

  if (activeDirection && item.directionTags.includes(activeDirection)) {
    reasons.push(`命中当前方向 ${activeDirection}`);
  }

  if (item.hotScore >= 85) {
    reasons.push("近期讨论度高，适合优先扫读");
  } else if (item.hotScore >= 60) {
    reasons.push("热度稳定，值得先做阅读判断");
  } else {
    reasons.push("新入池论文，适合快速判断相关性");
  }

  if (item.publishedAt) {
    const recency = formatRecency(item.publishedAt);

    if (recency === "今天更新" || recency === "1 天内") {
      reasons.push("发布时间很近，适合追踪最新方向");
    }
  }

  if (item.primaryCategory) {
    reasons.push(`主分类 ${item.primaryCategory}`);
  }

  if (item.directionTags.length >= 2) {
    reasons.push("跨主题关联，适合扩展研究视角");
  }

  return reasons.slice(0, 3);
}

function getFeedbackCopy(input: {
  totalReadCount: number;
  completedTaskCount: number;
  activeDirection: string | null;
  topDirection: string | null;
}) {
  if (input.completedTaskCount >= 3) {
    return {
      title: "今天已经形成完整闭环",
      body: "你已经完成了浏览、筛选和理解检查，接下来更适合把高价值论文加入后续精读。"
    };
  }

  if (input.totalReadCount >= 6) {
    return {
      title: "阅读节奏正在稳定下来",
      body: input.topDirection
        ? `你最近最常读的是 ${input.topDirection}，可以继续沿这个方向做更深入的比较阅读。`
        : "已经积累了一批阅读轨迹，接下来更适合从中挑出真正值得深读的论文。"
    };
  }

  if (input.activeDirection) {
    return {
      title: `先在 ${input.activeDirection} 方向建立手感`,
      body: "首轮目标不是读完，而是先快速判断哪些论文值得留下来继续看。"
    };
  }

  return {
    title: "先从 1 篇开始建立研究节奏",
    body: "今天只需要先点开几篇速览，找到一篇愿意继续深读的论文，系统就会开始形成你的阅读轨迹。"
  };
}

function TaskProgressCard({ task }: { task: TaskDefinition }) {
  const progress = clampProgress(task.value, task.goal);
  const isDone = task.value >= task.goal;

  return (
    <div className={styles.taskCard}>
      <div className={styles.taskTopline}>
        <div>
          <strong className={styles.taskLabel}>{task.label}</strong>
          <p className={styles.taskHelper}>{task.helper}</p>
        </div>
        <span className={isDone ? styles.taskCountDone : styles.taskCount}>
          {task.value}/{task.goal}
        </span>
      </div>
      <div className={styles.progressTrack} aria-hidden="true">
        <div className={styles.progressFill} style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}

function RecommendationRow(props: {
  item: RecommendationItem;
  activeDirection: string | null;
}) {
  const reasons = buildRecommendationReasons(props.item, props.activeDirection);

  return (
    <Link
      href={`/papers/${props.item.id}`}
      className={styles.paperRow}
      pendingTitle="正在打开论文"
    >
      <div className={styles.paperRowMain}>
        <div className={styles.paperTitleBlock}>
          <strong className={styles.paperTitle}>{props.item.title}</strong>
          <p className={styles.paperAuthors}>
            {props.item.authors.slice(0, 3).join(", ") || "作者待同步"}
          </p>
        </div>

        <div className={styles.inlineTagList}>
          {props.item.directionTags.slice(0, 3).map((tag) => (
            <span key={`${props.item.id}-${tag}`} className={styles.tag}>
              {tag}
            </span>
          ))}
        </div>

        <div className={styles.reasonList}>
          {reasons.map((reason) => (
            <span key={reason} className={styles.reasonChip}>
              {reason}
            </span>
          ))}
        </div>
      </div>

      <div className={styles.paperRowMeta}>
        <span>{props.item.primaryCategory ?? props.item.source}</span>
        <span>{formatRecency(props.item.publishedAt)}</span>
        <span>Hot {props.item.hotScore}</span>
      </div>
    </Link>
  );
}

export default async function Home({ searchParams }: HomePageProps) {
  const resolvedSearchParams = (await searchParams) ?? {};
  const activeDirection = isValidDirectionTag(resolvedSearchParams.direction)
    ? resolvedSearchParams.direction
    : null;
  const requestedPage = normalizePage(resolvedSearchParams.page);
  const anonToken = await getAnonymousTokenFromRequestContext();
  const pageOffset = (requestedPage - 1) * RECOMMENDATION_PAGE_SIZE;

  const [totalRecommendations, recommendations, dashboard] = await Promise.all([
    countRecommendationPoolSafe({
      direction: activeDirection,
      daysWindow: RECOMMENDATION_DAYS_WINDOW
    }),
    listRecommendationsSafe({
      direction: activeDirection,
      limit: RECOMMENDATION_PAGE_SIZE,
      offset: pageOffset,
      daysWindow: RECOMMENDATION_DAYS_WINDOW
    }),
    getHomeDashboardSafe(anonToken)
  ]);

  const totalPages = Math.max(1, Math.ceil(totalRecommendations / RECOMMENDATION_PAGE_SIZE));
  const currentPage = Math.min(requestedPage, totalPages);
  const effectivePageOffset = (currentPage - 1) * RECOMMENDATION_PAGE_SIZE;
  const visibleRecommendations =
    effectivePageOffset === pageOffset
      ? recommendations
      : await listRecommendationsSafe({
          direction: activeDirection,
          limit: RECOMMENDATION_PAGE_SIZE,
          offset: effectivePageOffset,
          daysWindow: RECOMMENDATION_DAYS_WINDOW
        });

  const featuredRecommendation = visibleRecommendations[0] ?? null;
  const remainingRecommendations = visibleRecommendations.slice(1);
  const taskDefinitions = buildTaskDefinitions(dashboard.dailyTasks);
  const completedTaskCount = getCompletedTaskCount(dashboard.dailyTasks);
  const overallProgress = getOverallProgress(dashboard.dailyTasks);
  const topDirection = dashboard.directionProgress[0]?.direction ?? null;
  const feedbackCopy = getFeedbackCopy({
    totalReadCount: dashboard.totalReadCount,
    completedTaskCount,
    activeDirection,
    topDirection
  });

  const visibleStart = totalRecommendations === 0 ? 0 : effectivePageOffset + 1;
  const visibleEnd = Math.min(effectivePageOffset + visibleRecommendations.length, totalRecommendations);
  const paginationPages = Array.from({ length: totalPages }, (_, index) => index + 1);

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.topbar}>
          <div className={styles.brandBlock}>
            <p className={styles.eyebrow}>Research Mission Control</p>
            <h1 className={styles.pageTitle}>AI 论文推荐与速览</h1>
          </div>
          <div className={styles.topbarMeta}>
            <span className={styles.metaChip}>{formatMissionDate()}</span>
            <span className={styles.metaChip}>
              {activeDirection ? `当前方向 · ${activeDirection}` : "全部方向"}
            </span>
          </div>
        </header>

        <section className={styles.commandDeck}>
          <section className={`${styles.panel} ${styles.heroPanel}`}>
            <div className={styles.heroCopy}>
              <p className={styles.sectionLabel}>Today&apos;s Mission</p>
              <h2 className={styles.heroTitle}>先判断今天该看什么，再决定哪些论文值得继续深读。</h2>
              <p className={styles.heroBody}>
                这是一个研究任务工作台，不是传统论文数据库。首页优先回答三件事：先看什么、为什么值得看、今天推进到哪一步。
              </p>
            </div>

            <HomeSearchForm />
            {false ? <form action="/lookup" method="get" className={styles.searchForm}>
              <div className={styles.searchRow}>
                <input
                  type="text"
                  name="q"
                  placeholder="粘贴 arXiv 链接、输入 arXiv ID、关键词或论文标题"
                  className={styles.searchInput}
                />
                <button type="submit" className={styles.searchButton}>
                  开始检索
                </button>
              </div>

              <div className={styles.quickLinks}>
                <Link href="/lookup?q=2604.21927" className={styles.quickLink}>
                  试试 arXiv ID
                </Link>
                <Link href="/lookup?q=retrieval%20augmented%20generation" className={styles.quickLink}>
                  试试研究关键词
                </Link>
                <Link href="/search?q=multimodal%20reasoning" className={styles.quickLink}>
                  浏览本地论文库
                </Link>
              </div>
            </form> : null}
          </section>

          <aside className={`${styles.panel} ${styles.missionPanel}`}>
            <div className={styles.missionHeader}>
              <div>
                <p className={styles.sectionLabel}>Mission Progress</p>
                <h2 className={styles.missionTitle}>{overallProgress}% 今日推进度</h2>
              </div>
              <div className={styles.missionBadge}>{completedTaskCount}/3 已完成</div>
            </div>

            <div className={styles.missionMeter}>
              <div className={styles.missionMeterTrack} aria-hidden="true">
                <div className={styles.missionMeterFill} style={{ width: `${overallProgress}%` }} />
              </div>
              <p className={styles.missionHint}>
                {completedTaskCount === 0
                  ? "先点开 1 篇速览，开始今天的研究节奏。"
                  : completedTaskCount < 3
                    ? "已经有进展了，接下来把高价值论文收藏起来。"
                    : "今天的核心闭环已经完成，可以转向更深入的精读。"}
              </p>
            </div>

            <div className={styles.missionStats}>
              <div className={styles.statCard}>
                <span className={styles.statLabel}>累计阅读</span>
                <strong className={styles.statValue}>{dashboard.totalReadCount}</strong>
                <span className={styles.statMeta}>篇已进入阅读轨迹</span>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statLabel}>主攻方向</span>
                <strong className={styles.statValue}>{topDirection ?? "待形成"}</strong>
                <span className={styles.statMeta}>阅读记录会逐步沉淀方向偏好</span>
              </div>
            </div>
          </aside>
        </section>

        <section className={styles.bodyGrid}>
          <section className={styles.primaryColumn}>
            <section id="today-picks" className={`${styles.panel} ${styles.recommendPanel}`}>
              <div className={styles.panelHeader}>
                <div>
                  <p className={styles.sectionLabel}>Today&apos;s Picks</p>
                  <h2 className={styles.panelTitle}>今日推荐论文</h2>
                  <p className={styles.panelBody}>
                    近 30 天论文池中按热度与发布时间排序，先快速比较，再决定哪篇值得点进去看结构化速览。
                  </p>
                </div>

                <div className={styles.filterRail}>
                  <Link
                    href={buildHomeHref({
                      direction: null,
                      page: 1
                    })}
                    className={activeDirection === null ? styles.filterChipActive : styles.filterChip}
                  >
                    全部
                  </Link>
                  {DIRECTION_TAGS.filter((tag) => tag !== "other").map((tag) => (
                    <Link
                      key={tag}
                      href={buildHomeHref({
                        direction: tag,
                        page: 1
                      })}
                      className={activeDirection === tag ? styles.filterChipActive : styles.filterChip}
                    >
                      {tag}
                    </Link>
                  ))}
                </div>
              </div>

              <div className={styles.feedMetaRow}>
                <span>
                  当前显示 {visibleStart}-{visibleEnd} / {totalRecommendations}
                </span>
                <span>
                  第 {currentPage} / {totalPages} 页
                </span>
              </div>

              {featuredRecommendation ? (
                <Link href={`/papers/${featuredRecommendation.id}`} className={styles.featuredPaper}>
                  <div className={styles.featuredLead}>
                    <span className={styles.featuredKicker}>优先速览</span>
                    <h3 className={styles.featuredTitle}>{featuredRecommendation.title}</h3>
                    <p className={styles.featuredAuthors}>
                      {featuredRecommendation.authors.slice(0, 4).join(", ") || "作者待同步"}
                    </p>
                  </div>

                  <div className={styles.featuredMetaGrid}>
                    <div className={styles.featuredMetaCard}>
                      <span className={styles.featuredMetaLabel}>为什么先看</span>
                      <div className={styles.featuredReasonList}>
                        {buildRecommendationReasons(featuredRecommendation, activeDirection).map((reason) => (
                          <span key={reason} className={styles.reasonChipStrong}>
                            {reason}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className={styles.featuredMetaCard}>
                      <span className={styles.featuredMetaLabel}>阅读判断线索</span>
                      <div className={styles.featuredSignals}>
                        <span>{featuredRecommendation.primaryCategory ?? featuredRecommendation.source}</span>
                        <span>{formatPublishedDate(featuredRecommendation.publishedAt)}</span>
                        <span>Hot {featuredRecommendation.hotScore}</span>
                      </div>
                      <div className={styles.inlineTagList}>
                        {featuredRecommendation.directionTags.map((tag) => (
                          <span key={`${featuredRecommendation.id}-${tag}`} className={styles.tagStrong}>
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </Link>
              ) : (
                <div className={styles.emptyState}>
                  {activeDirection
                    ? `当前方向 ${activeDirection} 暂时还没有推荐结果，可以切回全部方向继续浏览。`
                    : "当前还没有可展示的推荐论文。执行 `npm run hydrate:paper-pool` 后，这里会出现最近 30 天的候选论文。"}
                </div>
              )}

              {remainingRecommendations.length > 0 ? (
                <div className={styles.paperList}>
                  {remainingRecommendations.map((item) => (
                    <RecommendationRow
                      key={item.id}
                      item={item}
                      activeDirection={activeDirection}
                    />
                  ))}
                </div>
              ) : null}

              {totalPages > 1 ? (
                <div className={styles.pagination}>
                  <Link
                    href={buildHomeHref({
                      direction: activeDirection,
                      page: Math.max(1, currentPage - 1)
                    })}
                    className={currentPage === 1 ? styles.pageChipDisabled : styles.pageChip}
                    aria-disabled={currentPage === 1}
                  >
                    上一页
                  </Link>

                  {paginationPages.map((pageNumber) => (
                    <Link
                      key={pageNumber}
                      href={buildHomeHref({
                        direction: activeDirection,
                        page: pageNumber
                      })}
                      className={pageNumber === currentPage ? styles.pageChipActive : styles.pageChip}
                    >
                      {pageNumber}
                    </Link>
                  ))}

                  <Link
                    href={buildHomeHref({
                      direction: activeDirection,
                      page: Math.min(totalPages, currentPage + 1)
                    })}
                    className={currentPage === totalPages ? styles.pageChipDisabled : styles.pageChip}
                    aria-disabled={currentPage === totalPages}
                  >
                    下一页
                  </Link>
                </div>
              ) : null}
            </section>
          </section>

          <aside className={styles.sidebar}>
            <section className={`${styles.panel} ${styles.sidePanel}`}>
              <div className={styles.sidePanelHeader}>
                <div>
                  <p className={styles.sectionLabel}>Daily Tasks</p>
                  <h2 className={styles.panelTitle}>每日任务</h2>
                </div>
                <span className={styles.inlineBadge}>{completedTaskCount}/3 完成</span>
              </div>

              <div className={styles.taskStack}>
                {taskDefinitions.map((task) => (
                  <TaskProgressCard key={task.label} task={task} />
                ))}
              </div>
            </section>

            <section className={`${styles.panel} ${styles.sidePanel}`}>
              <div className={styles.sidePanelHeader}>
                <div>
                  <p className={styles.sectionLabel}>Direction Progress</p>
                  <h2 className={styles.panelTitle}>方向进度</h2>
                </div>
              </div>

              {dashboard.directionProgress.length > 0 ? (
                <div className={styles.directionStack}>
                  {dashboard.directionProgress.map((item) => (
                    <div key={item.direction} className={styles.directionRow}>
                      <div className={styles.directionTopline}>
                        <strong>{item.direction}</strong>
                        <span>{item.readCount} 篇</span>
                      </div>
                      <div className={styles.progressTrack} aria-hidden="true">
                        <div
                          className={styles.progressFillMuted}
                          style={{ width: `${Math.min(100, item.readCount * 18)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className={styles.subtleEmpty}>
                  还没有形成方向阅读轨迹。先打开一篇感兴趣的论文，系统就会开始记录你的研究路径。
                </div>
              )}
            </section>

            <section className={`${styles.panel} ${styles.sidePanel}`}>
              <div className={styles.sidePanelHeader}>
                <div>
                  <p className={styles.sectionLabel}>Favorites</p>
                  <h2 className={styles.panelTitle}>收藏入口</h2>
                </div>
                <span className={styles.inlineBadge}>
                  今日已加入 {dashboard.dailyTasks.favoritesAdded}/{dashboard.dailyTasks.favoritesGoal}
                </span>
              </div>

              <p className={styles.panelBody}>
                看到值得继续读的论文时，在详情页点收藏，它就会进入你的收藏列表。首页先帮你把今天最值得筛选的论文摆出来。
              </p>

              <div className={styles.actionRow}>
                <Link href="/favorites" className={styles.secondaryButton}>
                  打开收藏
                </Link>
                <a href="#today-picks" className={styles.tertiaryButton}>
                  先去今日推荐挑一篇
                </a>
              </div>
            </section>

            <section className={`${styles.panel} ${styles.sidePanel}`}>
              <div className={styles.sidePanelHeader}>
                <div>
                  <p className={styles.sectionLabel}>Reading Feedback</p>
                  <h2 className={styles.panelTitle}>最近阅读反馈</h2>
                </div>
              </div>

              <div className={styles.feedbackCard}>
                <strong className={styles.feedbackTitle}>{feedbackCopy.title}</strong>
                <p className={styles.feedbackBody}>{feedbackCopy.body}</p>
              </div>

              <div className={styles.feedbackMetrics}>
                <div className={styles.feedbackMetric}>
                  <span className={styles.feedbackMetricLabel}>今日速览</span>
                  <strong>{dashboard.dailyTasks.viewedBriefs}</strong>
                </div>
                <div className={styles.feedbackMetric}>
                  <span className={styles.feedbackMetricLabel}>理解检查</span>
                  <strong>{dashboard.dailyTasks.quizzesCompleted}</strong>
                </div>
                <div className={styles.feedbackMetric}>
                  <span className={styles.feedbackMetricLabel}>活跃方向</span>
                  <strong>{topDirection ?? "待形成"}</strong>
                </div>
              </div>
            </section>
          </aside>
        </section>
      </div>
    </main>
  );
}
