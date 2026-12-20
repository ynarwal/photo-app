import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";

export { KIT_LINE_MAX, LONG_NAME_CHARS } from "./views";

export const printKit: Feature = {
  name: "print-kit",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
};
