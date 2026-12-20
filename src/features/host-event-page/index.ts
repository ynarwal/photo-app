import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";
import { HOST_EVENT_STYLESHEET_CSS } from "./styles";

export { CHECKLIST_ITEMS } from "./settings";
export { WELCOME_NOTE_MAX, WELCOME_SIGNATURE_MAX } from "./settings-forms";

export const hostEventPage: Feature = {
  name: "host-event-page",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  css: HOST_EVENT_STYLESHEET_CSS,
};
