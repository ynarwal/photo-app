import type { Feature } from "../../core/feature";
import { routes } from "./routes";

export { SAMPLE_PHOTOS } from "./sample-photos";
export { sampleEvent } from "./views";

export const demo: Feature = {
  name: "demo",
  basePath: "/",
  routes,
};
