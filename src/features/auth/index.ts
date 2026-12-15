import type { Feature } from "../../core/feature";
import { routes } from "./routes";

export const auth: Feature = {
  name: "auth",
  basePath: "/",
  routes,
};
