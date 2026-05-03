import "./load-env";

import { prepareRecentPapersForBriefs } from "../src/server/papers/service";

async function main() {
  const result = await prepareRecentPapersForBriefs({
    limit: 3
  });

  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
