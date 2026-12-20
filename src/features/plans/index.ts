import type { Feature } from "../../core/feature";
import { emailHostAtLimits } from "./limits";
import { routes } from "./routes";
import { packCredits, packCreditsStatement } from "./queries";
import { canUsePack, checkoutReturn, planLine } from "./tiers";
import { UPGRADE_CSS, UpgradeCard, UpgradeSheet, UsePrepaidEvent } from "./views";

export { countGuest, findPackCredits } from "./queries";
export { countUploader, emailHostAtLimits } from "./limits";
export { FREE_LIMIT, GUEST_LIMITS, PACK_OFFER, PRICE_LIST, upgradeOffers } from "./tiers";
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
    sheet: (event, url, spots = []) => UpgradeSheet({ event, openOnLoad: url.pathname.endsWith("/upgrade"), top: spots.map((spot) => spot.topOfUpgradeSheet) }),
    load: (env, event) => {
      if (!canUsePack(event.plan)) return null;
      return {
        statement: packCreditsStatement(env, event.host_email),
        render: (result) => {
          const { left } = packCredits(result);
          return left > 0 ? { topOfUpgradeSheet: UsePrepaidEvent({ eventId: event.id, left }) } : {};
        },
      };
    },
  },
  on: {
    guestContributed: (env, { eventId }) => emailHostAtLimits(env, eventId),
  },
};
