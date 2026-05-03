import { and, desc, eq, gte, lt, sql } from "drizzle-orm";

import { getDb } from "@/server/db/client";
import { anonymousUsers, events, favorites, papers } from "@/server/db/schema";

import {
  DIRECTION_TAGS,
  type DirectionProgressItem,
  type FavoriteQueueItem,
  type HomeDashboard,
  type PaperExperienceState
} from "./types";

function getTodayRange() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);

  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  return { start, end };
}

async function findAnonymousUserIdByToken(anonToken: string) {
  const db = getDb();
  const rows = await db
    .select({
      id: anonymousUsers.id
    })
    .from(anonymousUsers)
    .where(eq(anonymousUsers.anonToken, anonToken))
    .limit(1);

  return rows[0]?.id ?? null;
}

async function getOrCreateAnonymousUserId(anonToken: string) {
  const db = getDb();
  const now = new Date();
  const rows = await db
    .insert(anonymousUsers)
    .values({
      anonToken,
      lastSeenAt: now
    })
    .onConflictDoUpdate({
      target: anonymousUsers.anonToken,
      set: {
        lastSeenAt: now,
        updatedAt: now
      }
    })
    .returning({
      id: anonymousUsers.id
    });

  return rows[0]?.id ?? null;
}

async function recordEvent(input: {
  userId: string;
  paperId?: string | null;
  eventName:
    | "paper_detail_view"
    | "favorite_add"
    | "favorite_remove"
    | "quiz_completed"
    | "quiz_skipped";
  page?: string;
  payloadJson?: Record<string, unknown>;
}) {
  const db = getDb();

  await db.insert(events).values({
    userId: input.userId,
    paperId: input.paperId ?? null,
    eventName: input.eventName,
    page: input.page,
    payloadJson: input.payloadJson ?? {}
  });
}

async function countDistinctPaperEventsForToday(input: {
  userId: string;
  eventName: "paper_detail_view" | "favorite_add" | "quiz_completed";
}) {
  const db = getDb();
  const { start, end } = getTodayRange();
  const rows = await db
    .select({
      count: sql<number>`count(distinct ${events.paperId})`
    })
    .from(events)
    .where(
      and(
        eq(events.userId, input.userId),
        eq(events.eventName, input.eventName),
        gte(events.createdAt, start),
        lt(events.createdAt, end)
      )
    );

  return Number(rows[0]?.count ?? 0);
}

async function getDirectionProgress(userId: string): Promise<DirectionProgressItem[]> {
  const db = getDb();
  const rows = await db
    .select({
      paperId: papers.id,
      directionTags: papers.directionTags
    })
    .from(events)
    .innerJoin(papers, eq(events.paperId, papers.id))
    .where(and(eq(events.userId, userId), eq(events.eventName, "paper_detail_view")))
    .groupBy(papers.id, papers.directionTags)
    .orderBy(desc(papers.id));

  const counts = new Map<string, number>();

  for (const tag of DIRECTION_TAGS) {
    if (tag !== "other") {
      counts.set(tag, 0);
    }
  }

  for (const row of rows) {
    const normalizedTags = Array.isArray(row.directionTags) ? row.directionTags : [];

    for (const tag of normalizedTags) {
      if (tag !== "other" && counts.has(tag)) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
  }

  return Array.from(counts.entries())
    .map(([direction, readCount]) => ({
      direction,
      readCount
    }))
    .filter((item) => item.readCount > 0)
    .sort((left, right) => right.readCount - left.readCount || left.direction.localeCompare(right.direction))
    .slice(0, 6);
}

async function getFavoriteState(userId: string, paperId: string) {
  const db = getDb();
  const rows = await db
    .select({
      id: favorites.id
    })
    .from(favorites)
    .where(and(eq(favorites.userId, userId), eq(favorites.paperId, paperId)))
    .limit(1);

  return Boolean(rows[0]);
}

async function listFavoritePapersForUser(userId: string): Promise<FavoriteQueueItem[]> {
  const db = getDb();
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
      primaryCategory: papers.primaryCategory,
      briefGenerationStatus: papers.briefGenerationStatus,
      favoritedAt: favorites.createdAt
    })
    .from(favorites)
    .innerJoin(papers, eq(favorites.paperId, papers.id))
    .where(eq(favorites.userId, userId))
    .orderBy(desc(favorites.createdAt));

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    authors: Array.isArray(row.authors)
      ? row.authors.filter((item): item is string => typeof item === "string")
      : [],
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    directionTags: Array.isArray(row.directionTags)
      ? row.directionTags.filter((item): item is string => typeof item === "string")
      : [],
    source: row.source,
    sourceUrl: row.sourceUrl,
    hotScore: row.hotScore,
    primaryCategory: row.primaryCategory,
    briefGenerationStatus: row.briefGenerationStatus,
    favoritedAt: row.favoritedAt.toISOString()
  }));
}

export async function recordPaperDetailView(anonToken: string | null, paperId: string) {
  if (!anonToken) {
    return;
  }

  const userId = await getOrCreateAnonymousUserId(anonToken);

  if (!userId) {
    return;
  }

  await recordEvent({
    userId,
    paperId,
    eventName: "paper_detail_view",
    page: `/papers/${paperId}`
  });
}

export async function getPaperExperienceState(
  anonToken: string | null,
  paperId: string
): Promise<PaperExperienceState> {
  if (!anonToken) {
    return {
      isFavorited: false
    };
  }

  const userId = await findAnonymousUserIdByToken(anonToken);

  if (!userId) {
    return {
      isFavorited: false
    };
  }

  return {
    isFavorited: await getFavoriteState(userId, paperId)
  };
}

export async function toggleFavoriteForPaper(anonToken: string | null, paperId: string) {
  if (!anonToken) {
    return {
      status: "missing_user" as const
    };
  }

  const userId = await getOrCreateAnonymousUserId(anonToken);

  if (!userId) {
    return {
      status: "missing_user" as const
    };
  }

  const db = getDb();
  const existingRows = await db
    .select({
      id: favorites.id
    })
    .from(favorites)
    .where(and(eq(favorites.userId, userId), eq(favorites.paperId, paperId)))
    .limit(1);

  const existing = existingRows[0];

  if (existing) {
    await db.delete(favorites).where(eq(favorites.id, existing.id));
    await recordEvent({
      userId,
      paperId,
      eventName: "favorite_remove",
      page: `/papers/${paperId}`
    });

    return {
      status: "removed" as const
    };
  }

  await db
    .insert(favorites)
    .values({
      userId,
      paperId
    })
    .onConflictDoNothing();

  await recordEvent({
    userId,
    paperId,
    eventName: "favorite_add",
    page: `/papers/${paperId}`
  });

  return {
    status: "added" as const
  };
}

export async function recordQuizCompletion(input: {
  anonToken: string | null;
  paperId: string;
  correctAnswers: number;
  totalQuestions: number;
}) {
  if (!input.anonToken) {
    return;
  }

  const userId = await getOrCreateAnonymousUserId(input.anonToken);

  if (!userId) {
    return;
  }

  await recordEvent({
    userId,
    paperId: input.paperId,
    eventName: "quiz_completed",
    page: `/papers/${input.paperId}`,
    payloadJson: {
      correctAnswers: input.correctAnswers,
      totalQuestions: input.totalQuestions
    }
  });
}

export async function recordQuizSkip(anonToken: string | null, paperId: string) {
  if (!anonToken) {
    return;
  }

  const userId = await getOrCreateAnonymousUserId(anonToken);

  if (!userId) {
    return;
  }

  await recordEvent({
    userId,
    paperId,
    eventName: "quiz_skipped",
    page: `/papers/${paperId}`
  });
}

export async function getHomeDashboard(anonToken: string | null): Promise<HomeDashboard> {
  const emptyDashboard: HomeDashboard = {
    dailyTasks: {
      viewedBriefs: 0,
      viewedBriefGoal: 3,
      favoritesAdded: 0,
      favoritesGoal: 1,
      quizzesCompleted: 0,
      quizzesGoal: 1
    },
    directionProgress: [],
    totalReadCount: 0
  };

  if (!anonToken) {
    return emptyDashboard;
  }

  const userId = await findAnonymousUserIdByToken(anonToken);

  if (!userId) {
    return emptyDashboard;
  }

  const [viewedBriefs, favoritesAdded, quizzesCompleted, directionProgress] = await Promise.all([
    countDistinctPaperEventsForToday({
      userId,
      eventName: "paper_detail_view"
    }),
    countDistinctPaperEventsForToday({
      userId,
      eventName: "favorite_add"
    }),
    countDistinctPaperEventsForToday({
      userId,
      eventName: "quiz_completed"
    }),
    getDirectionProgress(userId)
  ]);

  return {
    dailyTasks: {
      viewedBriefs,
      viewedBriefGoal: 3,
      favoritesAdded,
      favoritesGoal: 1,
      quizzesCompleted,
      quizzesGoal: 1
    },
    directionProgress,
    totalReadCount: directionProgress.reduce((sum, item) => sum + item.readCount, 0)
  };
}

export async function listFavoriteQueue(anonToken: string | null): Promise<FavoriteQueueItem[]> {
  if (!anonToken) {
    return [];
  }

  const userId = await findAnonymousUserIdByToken(anonToken);

  if (!userId) {
    return [];
  }

  return listFavoritePapersForUser(userId);
}

export async function getHomeDashboardSafe(anonToken: string | null) {
  try {
    return await getHomeDashboard(anonToken);
  } catch {
    return {
      dailyTasks: {
        viewedBriefs: 0,
        viewedBriefGoal: 3,
        favoritesAdded: 0,
        favoritesGoal: 1,
        quizzesCompleted: 0,
        quizzesGoal: 1
      },
      directionProgress: [],
      totalReadCount: 0
    } satisfies HomeDashboard;
  }
}

export async function listFavoriteQueueSafe(anonToken: string | null) {
  try {
    return await listFavoriteQueue(anonToken);
  } catch {
    return [] satisfies FavoriteQueueItem[];
  }
}

export async function getPaperExperienceStateSafe(anonToken: string | null, paperId: string) {
  try {
    return await getPaperExperienceState(anonToken, paperId);
  } catch {
    return {
      isFavorited: false
    } satisfies PaperExperienceState;
  }
}

export async function recordPaperDetailViewSafe(anonToken: string | null, paperId: string) {
  try {
    await recordPaperDetailView(anonToken, paperId);
  } catch {}
}
