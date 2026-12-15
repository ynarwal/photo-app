import type { Feature } from "../../core/feature";
import { routes } from "./routes";

export { EVENT_NAME_MAX } from "./views";
export { isRealDate } from "./routes";

export const hostHome: Feature = {
  name: "host-home",
  basePath: "/host",
  routes,
};
