import { EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { earlyStarts, routes } from "./routes";
import { FIRST_PHOTOS_CSS } from "./first-photos";
import { EVENT_PAGE_CSS } from "./styles";

export { EventDocument, PAGE_SCRIPTS } from "./views";
export { GridFragment } from "./grid-fragment";
export { Tile } from "./tile";
export { parseSort, parseTab, partsCss, type GridView, type PageMeta, type PageProps, type PartsCss, type PhotoRow } from "./page";

export const eventPage: Feature = {
  name: "event-page",
  basePath: EVENT_BASE_PATH,
  routes,
  earlyStarts,
  css: EVENT_PAGE_CSS + FIRST_PHOTOS_CSS,
};
