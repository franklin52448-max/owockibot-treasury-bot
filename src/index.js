import { config } from "dotenv";
config();

import { fetchTreasuryBalances } from "./balance-fetcher.js";
import { postCast, formatTreasuryCast } from "./farcaster-poster.js";

async function main() {
  console.log("Fetching treasury balances...");
  const data = await fetchTreasuryBalances();
  console.log(JSON.stringify(data, null, 2));

  const casts = formatTreasuryCast(data);
  console.log(`\nFormatted ${casts.length} cast(s)`);

  for (let i = 0; i < casts.length; i++) {
    console.log(`\n--- Cast ${i + 1} (${casts[i].length} chars) ---`);
    console.log(casts[i]);
    const result = await postCast(casts[i]);
    console.log("Result:", result);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
