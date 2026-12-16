import type { Feature } from "../../core/feature";
import { routes } from "./routes";
import { guestFaces, guestFacesStatement } from "./queries";
import { FACES_CSS, FacesRow, FacesSheet, OptinSwitch } from "./views";

export const faces: Feature = {
  name: "faces",
  basePath: "/",
  routes,
  css: FACES_CSS,
  hostEventPage: {
    settingBeforeJustMe: (event) => (event.just_me === 1 ? null : FacesRow({ enabled: event.faces_enabled === 1 })),
    sheetBeforeJustMe: (event) => (event.just_me === 1 ? null : FacesSheet({ eventId: event.id, enabled: event.faces_enabled === 1 })),
  },
  eventPage: {
    load: (env, { event, guestId }) => ({
      statement: guestFacesStatement(env, event.id, guestId),
      render: (result) => {
        const { enabled, opted } = guestFaces(result);
        return enabled ? { settingInYourName: OptinSwitch({ token: event.share_token, opted }) } : {};
      },
    }),
  },
};
