import type { Feature } from "../../core/feature";
import { routes } from "./routes";

export { SAMPLE_KINDS, SAMPLE_PHOTOS, SAMPLES, parseSampleKind } from "./sample-kinds";
export type { SampleKind } from "./sample-kinds";
export { demoPath, sampleEvent } from "./views";
export { AT_REST, FORMATIONS, photoFor, routeLine, SWAGS } from "./formations";
export type { Place } from "./formations";
export { doorScene } from "./drawings/door";
export { eveningSky, photoBack } from "./drawings/evening";
export { STATUE_SYMBOL, statue } from "./sample-photos";
export { KIND_PATHS, dealPhotos, dealToScreen, isInSample, photoAt, photoToCheck, photosIn } from "./landing-sample";
export { LANDING_SPOTS } from "./landing-spots";
export type { SpotName } from "./landing-spots";
export type { LandingSample, LandingSamples } from "./landing-sample";

export const demo: Feature = {
  name: "demo",
  basePath: "/",
  routes,
};
