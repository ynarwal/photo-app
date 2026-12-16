import type { Feature } from "../../core/feature";
import { routes } from "./routes";
import { INVITES_CSS } from "./views";

export { InviteSection } from "./views";

export const invites: Feature = {
  name: "invites",
  basePath: "/",
  routes,
  css: INVITES_CSS,
};
