import type { Feature } from "../../core/feature";
import { routes } from "./routes";

export { canView } from "./routes";

export const photoFiles: Feature = {
  name: "photo-files",
  basePath: "/",
  routes,
};
