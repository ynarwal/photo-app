import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";

export { challengesStatement, hostChallenges } from "./queries";
export { CHALLENGE_SECTION_CSS, CHALLENGE_STRIP_CSS, ChallengeSection, ChallengeStrip, type Challenge } from "./views";

export const challenges: Feature = {
  name: "challenges",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
};
