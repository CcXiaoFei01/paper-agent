import "./load-env";

import {
  generateBriefForPaperById,
  ingestLatestPapers,
  preparePaperForBriefById
} from "../src/server/papers/service";
import { listRecommendations } from "../src/server/papers/query-service";

const INGEST_LIMIT = 20;
const BRIEF_LIMIT = 5;

async function main() {
  const ingestResult = await ingestLatestPapers({
    maxResults: INGEST_LIMIT
  });

  const recommendations = await listRecommendations({
    limit: BRIEF_LIMIT
  });

  const briefResults = [];

  for (const paper of recommendations) {
    const prepareResult = await preparePaperForBriefById(paper.id);

    if (prepareResult.status === "failed" || prepareResult.status === "not_found") {
      briefResults.push({
        paperId: paper.id,
        title: paper.title,
        prepareStatus: prepareResult.status,
        reason: prepareResult.reason
      });
      continue;
    }

    const generateResult = await generateBriefForPaperById(paper.id, {
      forceRegenerate: true
    });

    briefResults.push({
      paperId: paper.id,
      title: paper.title,
      prepareStatus: prepareResult.status,
      generateStatus: generateResult.status,
      reason: "reason" in generateResult ? generateResult.reason : undefined
    });
  }

  console.log(
    JSON.stringify(
      {
        ingest: ingestResult,
        selectedCount: recommendations.length,
        briefResults
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
