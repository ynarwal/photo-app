import type { Feature } from "../../core/feature";
import { hasPaidFeatures } from "../../core/event";
import type { OwnedEvent } from "../../core/host-session";
import { routes } from "./routes";
import { eventLogo, logoStatement } from "./queries";
import { BAND_LOGO_CSS, BandLogo, LOGO_CSS, LogoRow, LogoSheet } from "./views";

export { addLogoIfNone } from "./queries";
export { logoResponse, parseLogoUpload } from "./routes";
export { LOGO_MAX_BYTES, LOGO_TYPES, logoUrl } from "./views";

// A company event shows its company's logo instead.
function hasOwnLogo(event: OwnedEvent): boolean {
  return event.site_id === null && hasPaidFeatures(event.plan);
}

// A free event gets no logo setting and no band logo; the upload route refuses it too.
export const logo: Feature = {
  name: "logo",
  basePath: "/",
  routes,
  hostEventPage: {
    css: LOGO_CSS,
    guestPageSetting: (event) => (hasOwnLogo(event) ? LogoRow({ logo: event.logo }) : null),
    sheet: (event) => (hasOwnLogo(event) ? LogoSheet({ eventId: event.id, shareToken: event.share_token, logo: event.logo }) : null),
  },
  eventPage: {
    cssAfterStylesheet: BAND_LOGO_CSS,
    load: (env, { event }) => {
      if (!hasPaidFeatures(event.plan)) return null;
      return {
        statement: logoStatement(env, event.id),
        render: (result) => {
          const logo = eventLogo(result);
          return logo ? { logo: BandLogo({ shareToken: event.share_token, logo }) } : {};
        },
      };
    },
  },
};
