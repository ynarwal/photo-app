import { EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { hasPaidFeatures, reactionsOf } from "../../core/event";
import { hasClips, hasClipsStatement } from "./queries";
import { routes } from "./routes";
import { REELS_CSS } from "./styles";
import { Reels } from "./views";

export const reels: Feature = {
  name: "reels",
  basePath: EVENT_BASE_PATH,
  routes,
  css: REELS_CSS,
  eventPage: {
    load: (env, { event, isHost }) => ({
      statement: hasClipsStatement(env, event.id),
      render: (result) => {
        const canGetClips = hasPaidFeatures(event.plan);
        return canGetClips || hasClips(result) ? { section: Reels({ isHost, reactions: reactionsOf(event) }) } : {};
      },
    }),
  },
};
