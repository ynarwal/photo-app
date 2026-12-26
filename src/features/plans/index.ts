import type { Feature, HostEventPageSpots } from "../../core/feature";
import { emailHostAtLimits, retryFailedLimitEmails } from "./limits";
import { routes } from "./routes";
import { planPageStatement, storedPhotos, unusedCredits } from "./host-page/queries";
import { showHeldPhotosOnBiggestEvents } from "./queries";
import { checkoutReturn, currencyFor, PHOTO_LIMITS, planComesFirst, planLine, upgradeOffers } from "./tiers";
import { PhotosFullCard, UPGRADE_CSS, UpgradeCard, UpgradeSheet } from "./views";

export { countGuest, findPackCredits, findUnusedGifts } from "./queries";
export { GIFT_LINES_CSS, GiftLines } from "./gift-lines";
export { GIFT_EMAIL_MAX, GIFT_NAME_MAX, GIFT_NOTE_MAX, type GiftField, type GiftValues } from "./gift";
export { openGiftCheckout } from "./gift-checkout";
export type { UnusedGift } from "./tiers";
export { countUploader, emailHostAtLimits, emailHostNearPhotoLimit, fullEventMessage, isNearPhotoLimit, noRoomForClipMessage } from "./limits";
export { BIG_TIER, currencyFor, FREE_LIMIT, GUEST_LIMITS, guestCount, HELD_PAST, guestRange, guestRoom, MOST_PHOTOS, namedPhotos, PACK_REFUND_DAYS, PAID_TIERS, paidPhotoLimits, PHOTO_LIMITS, planName, prepaidLine, price, priceList, upgradeOffers, type Currency } from "./tiers";
export { PackPicker } from "./pack-picker";
export { PACK_PICKER_CSS, SIZE_PICKER_CSS } from "./pack-picker-styles";
export { PACK_RANGE, START_PACK } from "./packs";
export { UPGRADE_CSS } from "./views";

function prepaidIn(spots: HostEventPageSpots[]) {
  return spots.flatMap((spot) => spot.prepaidEvents ?? []);
}

export const plans: Feature = {
  name: "plans",
  basePath: "/",
  routes,
  hostEventPage: {
    css: UPGRADE_CSS,
    guestCountInHeader: (event, counted, plainCount) => planLine(event.plan, counted, plainCount),
    cardAfterHeader: (event, url, country, counted, spots = []) => {
      const checkout = checkoutReturn(event.plan, url.searchParams);
      return planComesFirst(event.plan, counted, checkout) ? UpgradeCard({ event, counted, currency: currencyFor(country), checkout, prepaid: prepaidIn(spots) }) : null;
    },
    cardAfterChecklist: (event, url, country, counted, spots = []) => {
      const checkout = checkoutReturn(event.plan, url.searchParams);
      return planComesFirst(event.plan, counted, checkout) ? null : UpgradeCard({ event, counted, currency: currencyFor(country), checkout, prepaid: prepaidIn(spots) });
    },
    // The limit emails link to /host/events/:id/upgrade, which shows the page with this sheet open.
    sheet: (event, url, country, spots = []) => UpgradeSheet({ event, currency: currencyFor(country), openOnLoad: url.pathname.endsWith("/upgrade"), prepaid: prepaidIn(spots) }),
    // Events made before pricing have no photo limit and nothing to upgrade to.
    load: (env, event) => {
      const limit = PHOTO_LIMITS[event.plan];
      if (limit === null) return null;
      return {
        statement: planPageStatement(env, event.id, event.signed_in_email, event.plan),
        render: (result) => {
          const credits = unusedCredits(result);
          const isFull = storedPhotos(result) >= limit;
          return {
            ...(credits.length ? { prepaidEvents: credits } : {}),
            cardAfterHeader: isFull ? PhotosFullCard({ limit, canUpgrade: upgradeOffers(event.plan).length > 0 }) : undefined,
          };
        },
      };
    },
  },
  on: {
    guestContributed: (env, { eventId }) => emailHostAtLimits(env, eventId),
  },
  scheduled: (env) => showHeldPhotosOnBiggestEvents(env),
  everyFiveMinutes: (env) => retryFailedLimitEmails(env),
};
