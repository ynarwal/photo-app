import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";
import { challengesStatement, guestChallenges } from "./queries";
import { CHALLENGE_STRIP_CSS, ChallengeStrip } from "./views";

export { hostChallenges } from "./queries";
export { CHALLENGE_SECTION_CSS, ChallengeSection } from "./views";

export const challenges: Feature = {
  name: "challenges",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  eventPage: {
    cssBeforeStylesheet: CHALLENGE_STRIP_CSS,
    load: (env, { event, isHost, guestId, seesEveryone }) => ({
      statement: challengesStatement(env, event.id, guestId, seesEveryone),
      render: (result) => {
        const list = guestChallenges(result);
        const isViewOnly = event.just_me === 1 && !isHost;
        return isViewOnly || list.length === 0 ? {} : { strip: ChallengeStrip({ challenges: list }) };
      },
    }),
  },
};
