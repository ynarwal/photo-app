import { EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { hasPaidFeatures } from "../../core/event";
import { guestbookEntries, routes } from "./routes";
import { GUESTBOOK_CSS, Guestbook } from "./views";

export { GuestbookTab } from "./views";

export const guestbook: Feature = {
  name: "guestbook",
  basePath: EVENT_BASE_PATH,
  routes,
  zipFiles: (env, event) => guestbookEntries(env, event, "guestbook/"),
  css: GUESTBOOK_CSS,
  eventPage: {
    section: (event, isHost) => {
      const hasGuestbook = event.just_me !== 1 && hasPaidFeatures(event.plan);
      return hasGuestbook ? Guestbook({ token: event.share_token, isHost }) : null;
    },
  },
};
