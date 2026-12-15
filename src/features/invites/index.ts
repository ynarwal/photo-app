import type { Feature } from "../../core/feature";
import { routes } from "./routes";

export { InviteSection } from "./views";

export const invites: Feature = {
  name: "invites",
  basePath: "/",
  routes,
};
