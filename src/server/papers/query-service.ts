import {
  countRecommendations,
  getPaperDetail,
  getRecommendations,
  searchPapers
} from "./repository";

export async function listRecommendations(options?: {
  direction?: string | null;
  limit?: number;
  offset?: number;
  daysWindow?: number;
}) {
  return getRecommendations(options);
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
  return countRecommendations(options);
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
    return await getPaperDetail(paperId);
  } catch {
    return null;
  }
}
