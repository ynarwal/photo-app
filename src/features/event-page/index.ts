import { EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";
import { EVENT_PAGE_CSS } from "./styles";

export { EventDocument } from "./views";
export { SORTS, partsCss, type PageProps, type PartsCss, type PhotoRow } from "./page";

export const eventPage: Feature = {
  name: "event-page",
  basePath: EVENT_BASE_PATH,
  routes,
  css: EVENT_PAGE_CSS,
};
