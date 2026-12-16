import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { parseReveal } from "../../core/reveal";
import { routes } from "./routes";
import { othersCount, othersCountStatement } from "./queries";
import { REVEAL_CSS, REVEAL_STYLESHEET_CSS, RevealBand } from "./views";

export { REVEAL_CSS, RevealForm, RevealTime, revealWaitingPage } from "./views";

export const reveal: Feature = {
  name: "reveal",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  css: REVEAL_STYLESHEET_CSS,
  eventPage: {
    cssAfterStylesheet: REVEAL_CSS,
    load: (env, { event, isHost, guestId, revealed }) => {
      if (revealed) return null;
      const viewOnly = event.just_me === 1 && !isHost;
      return {
        statement: othersCountStatement(env, event.id, guestId),
        render: (result) => ({ strip: RevealBand({ reveal: parseReveal(event), isHost, viewOnly, othersCount: othersCount(result) }) }),
      };
    },
  },
};
