import "./load-env";

import { runPaperPoolRefresh } from "@/server/papers/maintenance";

function readNumericArg(flag: string, fallback: number) {
  const index = process.argv.findIndex((item) => item === flag);

  if (index === -1) {
    return fallback;
  }

  const value = Number.parseInt(process.argv[index + 1] ?? "", 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

async function main() {
  const maxResults = readNumericArg("--max-results", 50);
  const prepareLimit = readNumericArg("--prepare-limit", maxResults);
  const batchSize = readNumericArg("--batch-size", 5);
  const maxRounds = readNumericArg("--max-rounds", 20);

  console.log(`Hydrating paper pool with ${maxResults} papers...`);

  const summary = await runPaperPoolRefresh({
    maxResults,
    prepareLimit,
    batchSize,
    maxRounds
  });

  console.log("Hydration summary:");
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
