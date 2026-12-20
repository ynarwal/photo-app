import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";
import { challengesStatement, guestChallenges, hostChallenges, hostChallengesStatement } from "./queries";
import { CHALLENGE_SECTION_CSS, CHALLENGE_STRIP_CSS, ChallengeStrip, ChallengesRow, ChallengesSheet } from "./views";

export { eventChallenges } from "./queries";
export { CHALLENGES_MAX, CHALLENGE_NAME_MAX, type HostChallenge } from "./views";

export const challenges: Feature = {
  name: "challenges",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  hostEventPage: {
    css: CHALLENGE_SECTION_CSS,
    load: (env, event) => {
      if (event.just_me === 1) return null;
      return {
        statement: hostChallengesStatement(env, event.id),
        render: (result) => {
          const list = hostChallenges(result);
          return { settingAfterWelcome: ChallengesRow({ count: list.length }), sheetAfterWelcome: ChallengesSheet({ eventId: event.id, challenges: list }) };
        },
      };
    },
  },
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
