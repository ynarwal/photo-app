import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { parseWrapper } from "../../core/layout";
import { routes } from "./routes";
import { WRAPPER_CSS, WrapperRow, WrapperSheet } from "./views";

export const wrapper: Feature = {
  name: "wrapper",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  hostEventPage: {
    css: WRAPPER_CSS,
    guestPageSetting: (event) => WrapperRow({ wrapper: parseWrapper(event.wrapper) }),
    sheet: (event) => WrapperSheet({ eventId: event.id, wrapper: parseWrapper(event.wrapper) }),
  },
};
