import { EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";

export { COMMENT_MAX, removePhoto } from "./routes";

export const photoActions: Feature = {
  name: "photo-actions",
  basePath: EVENT_BASE_PATH,
  routes,
};
