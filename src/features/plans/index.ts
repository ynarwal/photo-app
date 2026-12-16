import type { Feature } from "../../core/feature";
import { emailHostAtLimits } from "./limits";
import { routes } from "./routes";

export { countGuest } from "./queries";
export { countUploader, emailHostAtLimits } from "./limits";
export { GUEST_LIMITS, PRICE_LIST, planLine } from "./tiers";
export { UPGRADE_CSS, UpgradeCard, UpgradeSheet } from "./views";

export const plans: Feature = {
  name: "plans",
  basePath: "/",
  routes,
  on: {
    guestContributed: (env, { eventId }) => emailHostAtLimits(env, eventId),
  },
};
