import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";

export { REVEAL_CSS, RevealBand, RevealForm, RevealTime, revealWaitingPage } from "./views";

export const reveal: Feature = {
  name: "reveal",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
};
