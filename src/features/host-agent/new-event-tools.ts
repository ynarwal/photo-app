import { EVENT_NAME_MAX, isRealDate } from "../host-home";
import { choiceArg, choiceSchema, problem, textArg, textSchema, type Tool } from "./tools";

export const NEW_EVENT_TOOLS: Tool[] = [
  {
    name: "create_event",
    description: "Create the event. Everything else can be set up once it exists.",
    properties: {
      name: textSchema("What guests see as the event's name, such as 'Priya & Tom's wedding'.", EVENT_NAME_MAX),
      date: { type: "string", description: "The day of the event, as YYYY-MM-DD." },
      who_adds_photos: choiceSchema("Who can add photos. Use everyone unless the host says only they will.", ["everyone", "just-me"]),
    },
    required: ["name", "date"],
    oncePerTurn: true,
    plan: (args) => {
      const name = textArg(args, "name");
      const date = textArg(args, "date");
      const mode = choiceArg(args, "who_adds_photos", ["everyone", "just-me"]) ?? "everyone";
      if (!name) return problem("Give the event a name.");
      if (!date || !isRealDate(date)) return problem("Give a real date as YYYY-MM-DD.");
      return { steps: [{ kind: "create", label: `Create ${name}`, path: "/host", fields: { name, date, mode } }] };
    },
  },
];
