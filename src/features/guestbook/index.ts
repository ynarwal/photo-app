import { EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { guestbookEntries, routes } from "./routes";
import { GUESTBOOK_CSS } from "./views";

export { Guestbook, GuestbookTab } from "./views";

export const guestbook: Feature = {
  name: "guestbook",
  basePath: EVENT_BASE_PATH,
  routes,
  zipFiles: (env, event) => guestbookEntries(env, event, "guestbook/"),
  css: GUESTBOOK_CSS,
};
