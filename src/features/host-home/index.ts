import type { Feature } from "../../core/feature";
import { routes } from "./routes";
import { HOST_HOME_STYLESHEET_CSS } from "./views";

export { END_DATE_MAX_DAYS_AFTER, endDateRange, isRealDate, parseEventDates, parseNewDates, type EventDates } from "./event-dates";
export { EVENT_NAME_MAX, PERSONAL } from "./new-event";
export { signedInMember } from "./routes";
export { type MemberSite } from "./queries";

export const hostHome: Feature = {
  name: "host-home",
  basePath: "/host",
  routes,
  css: HOST_HOME_STYLESHEET_CSS,
};
