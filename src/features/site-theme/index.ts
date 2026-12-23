import type { Feature } from "../../core/feature";
import { hasPaidFeatures } from "../../core/event";
import { routes } from "./routes";
import { COMPANY_LOGO_CSS, SITE_THEME_CSS, ThemeNote } from "./views";

// A company's theme on its events: the stylesheet and logo under each event's own path, the logo on the company's address for emails, and the note for its hosts.
export const siteTheme: Feature = {
  name: "site-theme",
  basePath: "/",
  routes,
  hostEventPage: {
    css: SITE_THEME_CSS,
    guestPageNote: (event) => (event.site_id === null ? null : ThemeNote({ isPaid: hasPaidFeatures(event.plan) })),
  },
  eventPage: { cssAfterStylesheet: COMPANY_LOGO_CSS },
};
