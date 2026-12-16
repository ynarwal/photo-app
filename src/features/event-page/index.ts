import { EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";
import { EVENT_PAGE_CSS } from "./styles";

export { EventDocument, PHOTO_MAX_BYTES, SELECTION_MAX } from "./views";
export { COMMENT_MAX } from "./viewer";
export { SORTS, partsCss, type PageProps, type PartsCss, type PhotoRow } from "./page";

export const eventPage: Feature = {
  name: "event-page",
  basePath: EVENT_BASE_PATH,
  routes,
  css: EVENT_PAGE_CSS,
};
