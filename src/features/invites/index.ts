import type { Feature } from "../../core/feature";
import { routes } from "./routes";
import { invitedEmails, invitedStatement } from "./queries";
import { INVITES_CSS, InviteSection } from "./views";

export const invites: Feature = {
  name: "invites",
  basePath: "/",
  routes,
  css: INVITES_CSS,
  hostEventPage: {
    load: (env, event) => {
      if (!event.invite_only) return null;
      return {
        statement: invitedStatement(env, event.id),
        render: (result) => ({ joinSheetSection: InviteSection({ event, invited: invitedEmails(result) }) }),
      };
    },
  },
};
