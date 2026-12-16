import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";
import { HOST_EVENT_STYLESHEET_CSS } from "./styles";

export const hostEventPage: Feature = {
  name: "host-event-page",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  css: HOST_EVENT_STYLESHEET_CSS,
};
