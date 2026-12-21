import type { Feature } from "../../core/feature";
import { routes } from "./routes";
import { HOST_HOME_STYLESHEET_CSS } from "./views";

export { EVENT_NAME_MAX, PERSONAL } from "./new-event";
export { isRealDate } from "./routes";
export { findMemberSites, type MemberSite } from "./queries";

export const hostHome: Feature = {
  name: "host-home",
  basePath: "/host",
  routes,
  css: HOST_HOME_STYLESHEET_CSS,
};
