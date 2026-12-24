import { EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { hasPaidFeatures } from "../../core/event";
import type { OpenEvent } from "../../core/queries";
import { guestbookEntries, routes } from "./routes";
import { messageCount, messageCountStatement, messages } from "./queries";
import { GUESTBOOK_CSS, Guestbook, GuestbookTab } from "./views";

function hasGuestbook(event: Pick<OpenEvent, "just_me" | "plan">): boolean {
  return event.just_me !== 1 && hasPaidFeatures(event.plan);
}

export const guestbook: Feature = {
  name: "guestbook",
  basePath: EVENT_BASE_PATH,
  routes,
  zipFiles: (env, event) => guestbookEntries(env, event, "guestbook/"),
  css: GUESTBOOK_CSS,
  earlyStarts: [{ path: "/guestbook", start: (_request, env, event) => messages.start(env, event.id) }],
  eventPage: {
    section: (event, isHost) => (hasGuestbook(event) ? Guestbook({ token: event.share_token, isHost }) : null),
    load: (env, { event }) => ({
      statement: messageCountStatement(env, event.id),
      render: (result) => (hasGuestbook(event) ? { tab: GuestbookTab({ count: messageCount(result) }) } : {}),
    }),
  },
};
