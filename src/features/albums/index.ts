import { EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { earlyStarts, routes } from "./routes";
import { Albums, ALBUMS_CSS, AlbumsTab } from "./views";

export const albums: Feature = {
  name: "albums",
  basePath: EVENT_BASE_PATH,
  routes,
  earlyStarts,
  eventPage: {
    cssAfterStylesheet: ALBUMS_CSS,
    tabAfterMine: () => AlbumsTab(),
    section: (event) => Albums({ token: event.share_token }),
  },
};
