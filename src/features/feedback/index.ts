import type { Feature } from "../../core/feature";
import { emailNewNotes } from "./digest";
import { deleteOldAttempts } from "./queries";
import { routes } from "./routes";

export const feedback: Feature = {
  name: "feedback",
  basePath: "/",
  routes,
  scheduled: (env) => deleteOldAttempts(env),
  everyFiveMinutes: (env) => emailNewNotes(env),
};
