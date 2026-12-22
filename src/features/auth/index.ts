import type { Feature } from "../../core/feature";
import { routes } from "./routes";

export { findPasskeys } from "./queries";
export { PASSKEYS_CSS, PasskeysButton, PasskeysSheets, type HostPasskey } from "./views";

export const auth: Feature = {
  name: "auth",
  basePath: "/",
  routes,
};
