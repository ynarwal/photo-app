import type { Feature } from "../../core/feature";
import { runDigests, runEmailCatchUp, runExpiry, runHostSummaries, runNightly, runRecaps } from "./jobs";
import { routes } from "./routes";
import { EXPIRY_CSS, expirySheet } from "./views";
import { raw } from "../../core/html";

export { daysLeft, expiryDate, expirySheet, formatExpiry } from "./views";
export { downloadLink, keepForNewDates, nightlyFinishedAt, recordNightlyFinished } from "./queries";
export { runDigests, runEmailCatchUp, runExpiry, runHostSummaries, runRecaps };

export const expiry: Feature = {
  name: "expiry",
  basePath: "/",
  routes,
  css: EXPIRY_CSS,
  eventPage: {
    sheetAfterYourName: (event) => raw(expirySheet(event)),
  },
  scheduled: (env) => runNightly(env),
  everyFiveMinutes: (env) => runEmailCatchUp(env),
};
