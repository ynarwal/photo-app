import type { Feature } from "../../core/feature";
import { routes } from "./routes";

export { SELECTION_MAX, canView } from "./routes";
export { PHOTO_MAX_BYTES } from "./upload";

export const photoFiles: Feature = {
  name: "photo-files",
  basePath: "/",
  routes,
};
