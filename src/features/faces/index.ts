import type { Feature } from "../../core/feature";
import { routes } from "./routes";
import { guestFaces, guestFacesStatement } from "./queries";
import { FACES_CSS, FACES_TAB_CSS, FacesRow, FacesSection, FacesSheet, FacesTab, OptinSwitch } from "./views";

export const faces: Feature = {
  name: "faces",
  basePath: "/",
  routes,
  css: FACES_CSS + FACES_TAB_CSS,
  hostEventPage: {
    settingBeforeJustMe: (event) => (event.just_me === 1 ? null : FacesRow({ enabled: event.faces_enabled === 1 })),
    sheetBeforeJustMe: (event) => (event.just_me === 1 ? null : FacesSheet({ eventId: event.id, enabled: event.faces_enabled === 1 })),
  },
  eventPage: {
    load: (env, { event, guestId, hasName }) => ({
      statement: guestFacesStatement(env, event.id, guestId),
      render: (result) => {
        const { enabled, opted } = guestFaces(result);
        if (!enabled) return {};
        const optin = { settingInYourName: OptinSwitch({ token: event.share_token, opted }) };
        // Like the opt-in switch, the tab waits until the guest has given their name.
        const isShown = hasName && event.just_me !== 1;
        if (!isShown) return optin;
        return { ...optin, tabAfterMine: FacesTab(), section: FacesSection({ token: event.share_token }) };
      },
    }),
  },
};
