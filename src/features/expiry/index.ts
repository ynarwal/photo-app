import type { Feature } from "../../core/feature";
import { runDigests, runExpiry, runHostSummaries, runRecaps } from "./jobs";
import { routes } from "./routes";
import { EXPIRY_CSS } from "./views";

export { daysLeft, expirySheet, formatExpiry } from "./views";
export { downloadLink } from "./queries";
export { runDigests, runExpiry, runHostSummaries, runRecaps };

export const expiry: Feature = {
  name: "expiry",
  basePath: "/",
  routes,
  css: EXPIRY_CSS,
  scheduled: async (env) => {
    await runExpiry(env);
    await runDigests(env);
    await runRecaps(env);
    await runHostSummaries(env);
  },
};
