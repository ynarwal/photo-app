import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";

export { renderHostEventPage } from "./routes";

export const hostEventPage: Feature = {
  name: "host-event-page",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
};
