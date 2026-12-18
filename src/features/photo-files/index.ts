import type { Feature } from "../../core/feature";
import { routes } from "./routes";

export { SELECTION_MAX } from "./routes";
export { viewablePhoto, type ViewablePhoto } from "./queries";
export { PHOTO_MAX_BYTES } from "./upload";

export const photoFiles: Feature = {
  name: "photo-files",
  basePath: "/",
  routes,
};
