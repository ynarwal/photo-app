import { EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { guestbookEntries, routes } from "./routes";

export { Guestbook, GuestbookTab } from "./views";

export const guestbook: Feature = {
  name: "guestbook",
  basePath: EVENT_BASE_PATH,
  routes,
  zipFiles: (env, event) => guestbookEntries(env, event, "guestbook/"),
};
