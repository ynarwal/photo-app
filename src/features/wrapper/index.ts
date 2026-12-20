import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { hasPaidFeatures } from "../../core/event";
import { parseWrapper } from "../../core/layout";
import { routes } from "./routes";
import { PaidWrapperRow, WRAPPER_CSS, WrapperRow, WrapperSheet } from "./views";

export { Swatch, WRAPPER_CSS } from "./views";

export const wrapper: Feature = {
  name: "wrapper",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  hostEventPage: {
    css: WRAPPER_CSS,
    guestPageSetting: (event) => (hasPaidFeatures(event.plan) ? WrapperRow({ wrapper: parseWrapper(event.wrapper) }) : PaidWrapperRow()),
    sheet: (event) => (hasPaidFeatures(event.plan) ? WrapperSheet({ eventId: event.id, wrapper: parseWrapper(event.wrapper) }) : null),
  },
};
