import type { Feature } from "../../core/feature";
import { routes } from "./routes";

export { sampleScene, sampleScenes, sampleUrl } from "./sample-scenes";
export { SAMPLE_KINDS, SAMPLE_PHOTOS, SAMPLES, parseSampleKind } from "./sample-kinds";
export type { SampleKind, SamplePhoto } from "./sample-kinds";
export { demoPath, sampleEvent } from "./views";
export { dealPhotos } from "./landing-sample";
export type { LandingSample, LandingSamples } from "./landing-sample";

export const demo: Feature = {
  name: "demo",
  basePath: "/",
  routes,
};
