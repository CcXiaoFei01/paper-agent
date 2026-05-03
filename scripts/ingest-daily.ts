import "./load-env";

import { ingestLatestPapers } from "../src/server/papers/service";

async function main() {
  const result = await ingestLatestPapers({
    maxResults: 20
  });

  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
