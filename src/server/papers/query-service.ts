import { unstable_cache } from "next/cache";

import {
  countRecommendations,
  getPaperDetail,
  getRecommendations,
  searchPapers
} from "./repository";

const getCachedRecommendations = unstable_cache(
  async (direction: string | null, limit: number, offset: number, daysWindow: number) => {
    return getRecommendations({
      direction,
      limit,
      offset,
      daysWindow
    });
  },
  ["paper-agent-recommendations"],
  {
    revalidate: 120
  }
);

const getCachedRecommendationCount = unstable_cache(
  async (direction: string | null, daysWindow: number) => {
    return countRecommendations({
      direction,
      daysWindow
    });
  },
  ["paper-agent-recommendation-count"],
  {
    revalidate: 120
  }
);

const getCachedPaperDetail = unstable_cache(
  async (paperId: string) => {
    return getPaperDetail(paperId);
  },
  ["paper-agent-paper-detail"],
  {
    revalidate: 120
  }
);

export async function listRecommendations(options?: {
  direction?: string | null;
  limit?: number;
  offset?: number;
  daysWindow?: number;
}) {
  return getCachedRecommendations(
    options?.direction ?? null,
    options?.limit ?? 20,
    options?.offset ?? 0,
    options?.daysWindow ?? 7
  );
}

export async function listRecommendationsSafe(options?: {
  direction?: string | null;
  limit?: number;
  offset?: number;
  daysWindow?: number;
}) {
  try {
    return await listRecommendations(options);
  } catch {
    return [];
  }
}

export async function countRecommendationPool(options?: {
  direction?: string | null;
  daysWindow?: number;
}) {
  return getCachedRecommendationCount(options?.direction ?? null, options?.daysWindow ?? 7);
}

export async function countRecommendationPoolSafe(options?: {
  direction?: string | null;
  daysWindow?: number;
}) {
  try {
    return await countRecommendationPool(options);
  } catch {
    return 0;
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
    return await getCachedPaperDetail(paperId);
  } catch {
    return null;
  }
}
