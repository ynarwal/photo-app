import type { Feature } from "../../core/feature";
import { parseReveal } from "../../core/reveal";
import { notifyEveryone } from "./notify";
import { routes } from "./routes";
import { GUEST_NOTIFICATIONS_CSS, GuestNotifications, NotificationsSheet, notificationsSetting } from "./views";

export const notifications: Feature = {
  name: "notifications",
  basePath: "/",
  routes,
  css: GUEST_NOTIFICATIONS_CSS,
  hostEventPage: {
    settingBeforeJustMe: (event) => (event.just_me === 1 ? null : notificationsSetting()),
    sheet: (event) => NotificationsSheet({ eventId: event.id }),
  },
  eventPage: {
    settingInYourName: (event, isHost) => {
      const neverSeesOthers = parseReveal(event).mode === "never";
      return isHost || neverSeesOthers ? null : GuestNotifications({ token: event.share_token });
    },
  },
  everyFiveMinutes: (env) => notifyEveryone(env),
};
