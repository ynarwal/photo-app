import type { Feature } from "../../core/feature";
import { isAgentOn } from "./flag";
import { routes } from "./routes";
import { ASSISTANT_CSS, EventAssistant, NewEventAssistant } from "./views";

export const hostAgent: Feature = {
  name: "host-agent",
  basePath: "/",
  routes,
  css: ASSISTANT_CSS,
  assistantCards: {
    forNewEvent: (env) => (isAgentOn(env) ? NewEventAssistant() : null),
    forEvent: (env, event) => (isAgentOn(env) ? EventAssistant({ eventId: event.id }) : null),
  },
};
