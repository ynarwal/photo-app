import type { Feature } from "../../core/feature";
import { hasPaidFeatures } from "../../core/event";
import { routes } from "./routes";
import { LOGO_CSS, LogoRow, LogoSheet } from "./views";

export { BAND_LOGO_CSS, BandLogo, logoUrl } from "./views";

// A free event gets no logo setting; the upload route refuses it too.
export const logo: Feature = {
  name: "logo",
  basePath: "/",
  routes,
  hostEventPage: {
    css: LOGO_CSS,
    guestPageSetting: (event) => (hasPaidFeatures(event.plan) ? LogoRow({ logo: event.logo }) : null),
    sheet: (event) => (hasPaidFeatures(event.plan) ? LogoSheet({ eventId: event.id, shareToken: event.share_token, logo: event.logo }) : null),
  },
};
