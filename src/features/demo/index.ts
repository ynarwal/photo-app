import type { Feature } from "../../core/feature";
import { routes } from "./routes";

export { SAMPLE_KINDS, SAMPLE_PHOTOS, SAMPLES, parseSampleKind } from "./sample-kinds";
export type { SampleKind } from "./sample-kinds";
export { demoPath, sampleEvent } from "./views";
export { AT_REST, FORMATIONS, photoFor, routeLine, SWAGS } from "./formations";
export type { Place } from "./formations";
export { dealPhotos, dealToScreen, isInSample, photoAt } from "./landing-sample";
export type { LandingSample, LandingSamples } from "./landing-sample";

export const demo: Feature = {
  name: "demo",
  basePath: "/",
  routes,
};
