import { EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";
import { EVENT_PAGE_CSS } from "./styles";

export { EventDocument } from "./views";
export { GridFragment } from "./grid-fragment";
export { parseSort, parseTab, partsCss, type GridView, type PageMeta, type PageProps, type PartsCss, type PhotoRow } from "./page";

export const eventPage: Feature = {
  name: "event-page",
  basePath: EVENT_BASE_PATH,
  routes,
  css: EVENT_PAGE_CSS,
};
