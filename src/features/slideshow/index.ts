import { EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";

export { slideshowDocument } from "./views";

export const slideshow: Feature = {
  name: "slideshow",
  basePath: EVENT_BASE_PATH,
  routes,
};
