import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";

export const printKit: Feature = {
  name: "print-kit",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
};
