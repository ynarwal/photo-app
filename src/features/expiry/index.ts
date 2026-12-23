import type { Feature } from "../../core/feature";
import { runDigests, runExpiry, runHostSummaries, runRecaps } from "./jobs";
import { routes } from "./routes";
import { EXPIRY_CSS, expirySheet } from "./views";
import { raw } from "../../core/html";

export { daysLeft, expiryDate, expirySheet, keptDaysLeft, formatExpiry } from "./views";
export { downloadLink, keepForDate, nightlyFinishedAt, recordNightlyFinished } from "./queries";
export { runDigests, runExpiry, runHostSummaries, runRecaps };

// In this order, so a deleted event's guests get no digest. Each step runs even when an earlier one threw.
const NIGHTLY_STEPS = [
  { name: "expiry", run: runExpiry },
  { name: "digests", run: runDigests },
  { name: "recaps", run: runRecaps },
  { name: "host summaries", run: runHostSummaries },
];

async function runNightlySteps(env: Env): Promise<void> {
  const failed: string[] = [];
  for (const step of NIGHTLY_STEPS) {
    try {
      await step.run(env);
    } catch (error) {
      console.error(`nightly ${step.name} failed: ${error instanceof Error ? error.message : "unknown error"}`);
      failed.push(step.name);
    }
  }
  if (failed.length > 0) throw new Error(`steps failed: ${failed.join(", ")}`);
}

export const expiry: Feature = {
  name: "expiry",
  basePath: "/",
  routes,
  css: EXPIRY_CSS,
  eventPage: {
    sheetAfterYourName: (event) => raw(expirySheet(event)),
  },
  scheduled: runNightlySteps,
};
