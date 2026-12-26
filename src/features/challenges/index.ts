import { startStage } from "../../core/event-start";
import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";
import { challengesStatement, guestChallenges, hostChallenges, hostChallengesStatement } from "./queries";
import { CHALLENGE_SECTION_CSS, CHALLENGE_STRIP_CSS, ChallengeStrip, ChallengesSheet, challengesSetting } from "./views";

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
          return { settingAfterWelcome: challengesSetting(list.length), sheetAfterWelcome: ChallengesSheet({ eventId: event.id, challenges: list }) };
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
        const canAdd = isHost || (event.just_me !== 1 && startStage(event) !== "waiting");
        return canAdd && list.length > 0 ? { strip: ChallengeStrip({ challenges: list }) } : {};
      },
    }),
  },
};
