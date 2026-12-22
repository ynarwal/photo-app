import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { notifyHosts } from "./notify";
import { routes } from "./routes";
import { NotificationsRow, NotificationsSheet } from "./views";

export const notifications: Feature = {
  name: "notifications",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  hostEventPage: {
    settingBeforeJustMe: (event) => (event.just_me === 1 ? null : NotificationsRow()),
    sheet: (event) => NotificationsSheet({ eventId: event.id }),
  },
  everyFiveMinutes: (env) => notifyHosts(env),
};
