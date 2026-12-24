import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { hasPaidFeatures } from "../../core/event";
import { parseReveal } from "../../core/reveal";
import { routes } from "./routes";
import { othersCount, othersCountStatement } from "./queries";
import { REVEAL_CSS, REVEAL_STYLESHEET_CSS, RevealBand, RevealSheet, revealSetting } from "./views";

export { RevealForm, RevealTime, revealWaitingPage, type ScreenLook } from "./views";

export const reveal: Feature = {
  name: "reveal",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  css: REVEAL_STYLESHEET_CSS,
  hostEventPage: {
    css: REVEAL_CSS,
    settingAfterJoin: (event) => (hasPaidFeatures(event.plan) ? revealSetting(event) : null),
    sheetAfterJoin: (event) => (hasPaidFeatures(event.plan) ? RevealSheet({ eventId: event.id, columns: event }) : null),
  },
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
