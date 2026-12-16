import type { Feature } from "../../core/feature";
import { routes } from "./routes";
import { HOST_HOME_STYLESHEET_CSS } from "./views";

export { EVENT_NAME_MAX } from "./views";
export { isRealDate } from "./routes";

export const hostHome: Feature = {
  name: "host-home",
  basePath: "/host",
  routes,
  css: HOST_HOME_STYLESHEET_CSS,
};
