import type { Feature } from "../../core/feature";
import { emailHostAtLimits } from "./limits";
import { routes } from "./routes";
import { checkoutReturn, planLine } from "./tiers";
import { UPGRADE_CSS, UpgradeCard, UpgradeSheet } from "./views";

export { countGuest, findPackCredits } from "./queries";
export { countUploader, emailHostAtLimits } from "./limits";
export { FREE_LIMIT, GUEST_LIMITS, PRICE_LIST, upgradeOffers } from "./tiers";
export { UPGRADE_CSS } from "./views";

export const plans: Feature = {
  name: "plans",
  basePath: "/",
  routes,
  hostEventPage: {
    css: UPGRADE_CSS,
    guestCountInHeader: (event, counted, plainCount) => planLine(event.plan, counted, plainCount),
    cardAfterHeader: (event, url) => UpgradeCard({ event, checkout: checkoutReturn(event.plan, url.searchParams) }),
    // The limit emails link to /host/events/:id/upgrade, which shows the page with this sheet open.
    sheet: (event, url) => UpgradeSheet({ event, openOnLoad: url.pathname.endsWith("/upgrade") }),
  },
  on: {
    guestContributed: (env, { eventId }) => emailHostAtLimits(env, eventId),
  },
};
