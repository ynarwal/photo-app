import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { hasPaidFeatures } from "../../core/event";
import { parseWrapper } from "../../core/layout";
import { routes } from "./routes";
import { WRAPPER_CSS, WrapperSheet, paidWrapperSetting, wrapperSetting } from "./views";

export { Swatch, WRAPPER_CSS } from "./views";

export const wrapper: Feature = {
  name: "wrapper",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  hostEventPage: {
    css: WRAPPER_CSS,
    guestPageSetting: (event) => {
      if (event.site_id !== null) return null;
      return hasPaidFeatures(event.plan) ? wrapperSetting(parseWrapper(event.wrapper)) : paidWrapperSetting();
    },
    sheet: (event) => {
      const isOwnColour = event.site_id === null && hasPaidFeatures(event.plan);
      return isOwnColour ? WrapperSheet({ eventId: event.id, wrapper: parseWrapper(event.wrapper) }) : null;
    },
  },
};
