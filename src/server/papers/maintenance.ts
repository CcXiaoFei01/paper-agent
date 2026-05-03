import {
  ingestLatestPapers,
  prepareRecentPapersForBriefs,
  processPendingBriefs
} from "./service";

export type PaperPoolRefreshOptions = {
  maxResults?: number;
  prepareLimit?: number;
  batchSize?: number;
  maxRounds?: number;
};

function normalizePositiveInteger(value: number | undefined, fallback: number) {
  return Number.isFinite(value) && typeof value === "number" && value > 0 ? Math.floor(value) : fallback;
}

export async function runPaperPoolRefresh(options?: PaperPoolRefreshOptions) {
  const maxResults = normalizePositiveInteger(options?.maxResults, 50);
  const prepareLimit = normalizePositiveInteger(options?.prepareLimit, maxResults);
  const batchSize = normalizePositiveInteger(options?.batchSize, 5);
  const maxRounds = normalizePositiveInteger(options?.maxRounds, 20);

  const ingestResult = await ingestLatestPapers({
    maxResults
  });

  const prepareResult = await prepareRecentPapersForBriefs({
    limit: prepareLimit
  });

  const generationRounds: Array<{
    round: number;
    processedCount: number;
    completedCount?: number;
    degradedCount?: number;
    failedCount?: number;
    status?: string;
    reason?: string;
  }> = [];

  for (let round = 1; round <= maxRounds; round += 1) {
    const result = await processPendingBriefs({
      limit: batchSize
    });

    if (result.status !== "completed") {
      generationRounds.push({
        round,
        processedCount: 0,
        status: result.status,
        reason: "reason" in result ? result.reason : undefined
      });
      break;
    }

    generationRounds.push({
      round,
      processedCount: result.processedCount,
      completedCount: result.completedCount,
      degradedCount: result.degradedCount,
      failedCount: result.failedCount,
      status: result.status
    });

    if (result.processedCount === 0) {
      break;
    }
  }

  return {
    maxResults,
    prepareLimit,
    batchSize,
    maxRounds,
    ingestResult,
    prepareResult,
    generationRounds
  };
}
