import type { Feature } from "../../core/feature";
import { emailHostAtLimits } from "./limits";
import { routes } from "./routes";
import { unusedCredits, unusedCreditsStatement } from "./queries";
import { checkoutReturn, currencyFor, planComesFirst, planLine, upgradeOffers } from "./tiers";
import { UPGRADE_CSS, UpgradeCard, UpgradeSheet, UsePrepaidEvents } from "./views";

export { countGuest, findPackCredits, findUnusedGifts } from "./queries";
export { GIFT_LINES_CSS, GiftLines } from "./gift-page";
export type { UnusedGift } from "./tiers";
export { countUploader, emailHostAtLimits, emailHostNearPhotoLimit, fullEventMessage, isNearPhotoLimit } from "./limits";
export { currencyFor, FREE_LIMIT, GUEST_LIMITS, PACK, packOffer, paidPhotoLimits, PHOTO_LIMITS, priceList, upgradeOffers, type Currency } from "./tiers";
export { UPGRADE_CSS } from "./views";

export const plans: Feature = {
  name: "plans",
  basePath: "/",
  routes,
  hostEventPage: {
    css: UPGRADE_CSS,
    guestCountInHeader: (event, counted, plainCount) => planLine(event.plan, counted, plainCount),
    cardAfterHeader: (event, url, country, counted) => {
      const checkout = checkoutReturn(event.plan, url.searchParams);
      return planComesFirst(event.plan, counted, checkout) ? UpgradeCard({ event, currency: currencyFor(country), checkout }) : null;
    },
    cardAfterChecklist: (event, url, country, counted) => {
      const checkout = checkoutReturn(event.plan, url.searchParams);
      return planComesFirst(event.plan, counted, checkout) ? null : UpgradeCard({ event, currency: currencyFor(country), checkout });
    },
    // The limit emails link to /host/events/:id/upgrade, which shows the page with this sheet open.
    sheet: (event, url, country, spots = []) => UpgradeSheet({ event, currency: currencyFor(country), openOnLoad: url.pathname.endsWith("/upgrade"), top: spots.map((spot) => spot.topOfUpgradeSheet) }),
    load: (env, event) => {
      if (!upgradeOffers(event.plan).length) return null;
      return {
        statement: unusedCreditsStatement(env, event.signed_in_email, event.plan),
        render: (result) => {
          const credits = unusedCredits(result);
          return credits.length ? { topOfUpgradeSheet: UsePrepaidEvents({ eventId: event.id, credits }) } : {};
        },
      };
    },
  },
  on: {
    guestContributed: (env, { eventId }) => emailHostAtLimits(env, eventId),
  },
};
