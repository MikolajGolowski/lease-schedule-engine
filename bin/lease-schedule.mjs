#!/usr/bin/env node
/**
 * Zero-dependency CLI for lease-schedule-engine (OptionClock open-source core).
 * Usage:
 *   lease-schedule-engine sample
 *   lease-schedule-engine analyze <rent-roll.csv|rent-roll.xlsx> [--as-of YYYY-MM-DD]
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  analyzePortfolio,
  parseRentRollBytes,
  SAMPLE_PORTFOLIO_12,
} from "../dist/index.js";

const args = process.argv.slice(2);
const cmd = args[0] || "help";

function getFlag(name) {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : undefined;
}

async function main() {
  const asOf = getFlag("--as-of");
  if (cmd === "sample") {
    const result = analyzePortfolio([...SAMPLE_PORTFOLIO_12], asOf);
    console.log(
      JSON.stringify(
        {
          as_of_date: result.as_of_date,
          summary: result.summary,
          rollover_stacking: result.rollover_stacking,
          top_urgent_deadlines: result.top_urgent_deadlines,
          disclaimer: result.disclaimer,
        },
        null,
        2
      )
    );
    return;
  }

  if (cmd === "analyze" && args[1]) {
    const filePath = resolve(args[1]);
    const bytes = new Uint8Array(readFileSync(filePath));
    const parsed = await parseRentRollBytes(bytes, filePath, 150);
    if (!parsed.ok) {
      console.error(JSON.stringify({ ok: false, issues: parsed.issues }, null, 2));
      process.exit(1);
    }
    const result = analyzePortfolio(parsed.leases, asOf);
    console.log(
      JSON.stringify(
        {
          as_of_date: result.as_of_date,
          summary: result.summary,
          rollover_stacking: result.rollover_stacking,
          top_urgent_deadlines: result.top_urgent_deadlines,
          disclaimer: result.disclaimer,
        },
        null,
        2
      )
    );
    return;
  }

  console.log(
    "lease-schedule-engine (MIT) — Commercial Lease Schedule & Option-Window Engine\n" +
      "Usage:\n" +
      "  lease-schedule-engine sample [--as-of YYYY-MM-DD]\n" +
      "  lease-schedule-engine analyze <rent-roll.csv|rent-roll.xlsx> [--as-of YYYY-MM-DD]\n\n" +
      "Hosted calculator & Live Watchdog: https://optionclock.techrelis.com?utm_source=npm\n" +
      "Support: mikolaj@techrelis.com"
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
