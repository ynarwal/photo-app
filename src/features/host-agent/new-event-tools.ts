import { EVENT_NAME_MAX, PERSONAL, isRealDate, type MemberSite } from "../host-home";
import { choiceArg, choiceSchema, problem, textArg, textSchema, type Tool } from "./tools";

// A host in no company gets no choice, so their events stay personal as before.
export function newEventTools(sites: MemberSite[]): Tool[] {
  const choices = [...sites.map((site) => site.name), PERSONAL];
  const forSchema = choiceSchema(`Whose event it is: one of the host's companies by name, or ${PERSONAL} for the host alone. Ask the host if they haven't said.`, choices);
  const hasCompanies = sites.length > 0;
  return [
    {
      name: "create_event",
      description: "Create the event. Everything else can be set up once it exists.",
      properties: {
        name: textSchema("What guests see as the event's name, such as 'Priya & Tom's wedding'.", EVENT_NAME_MAX),
        date: { type: "string", description: "The day of the event, as YYYY-MM-DD." },
        who_adds_photos: choiceSchema("Who can add photos. Use everyone unless the host says only they will.", ["everyone", "just-me"]),
        ...(hasCompanies ? { for: forSchema } : {}),
      },
      required: hasCompanies ? ["name", "date", "for"] : ["name", "date"],
      oncePerTurn: true,
      plan: (args) => {
        const name = textArg(args, "name");
        const date = textArg(args, "date");
        const mode = choiceArg(args, "who_adds_photos", ["everyone", "just-me"]) ?? "everyone";
        const owner = hasCompanies ? choiceArg(args, "for", choices) : PERSONAL;
        if (!name) return problem("Give the event a name.");
        if (!date || !isRealDate(date)) return problem("Give a real date as YYYY-MM-DD.");
        if (!owner) return problem(`Nothing was created. Say whose event it is: one of ${choices.join(", ")}. Ask the host if they haven't said.`);
        const site = sites.find((candidate) => candidate.name === owner);
        const label = site ? `Create ${name} for ${site.name}` : `Create ${name}`;
        return { steps: [{ kind: "create", label, path: "/host", fields: { name, date, mode, site: site ? String(site.id) : PERSONAL } }] };
      },
    },
  ];
}
