import { hasPaidFeatures } from "../../core/event";
import { areDatesFixed, DATES_FIXED_MESSAGE } from "../../core/event-start";
import { EMAIL_PATTERN } from "../../core/email";
import type { OwnedEvent } from "../../core/host-session";
import { CHALLENGES_MAX, CHALLENGE_NAME_MAX, type HostChallenge } from "../challenges";
import { CHECKLIST_ITEMS, WELCOME_NOTE_MAX, WELCOME_SIGNATURE_MAX } from "../host-event-page";
import { EVENT_NAME_MAX, isRealDate, parseNewDates } from "../host-home";
import { KIT_LINE_MAX } from "../print-kit";
import { SCREENS, screenStep } from "./screens";
import { SWITCHES, switchNames, type Switch } from "./switches";
import { choiceArg, choiceSchema, needsPaidPlan, problem, save, textArg, textSchema, type Args, type Tool } from "./tools";

const LOCAL_TIME = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d$/;
const TICKABLE_ITEMS = CHECKLIST_ITEMS.filter((item) => !item.auto).map((item) => item.key);
const REVEAL_MODES = ["now", "at", "never"] as const;

function emailArg(args: Args): string | null {
  const email = textArg(args, "email");
  return email !== null && EMAIL_PATTERN.test(email) ? email : null;
}

export function eventTools(event: OwnedEvent, challenges: HostChallenge[], hasPhotoLocations: boolean): Tool[] {
  const base = `/host/events/${event.id}`;
  const isPaid = hasPaidFeatures(event.plan);
  const switches = switchNames(hasPhotoLocations);
  const photoMapLine = hasPhotoLocations ? " photo_map: save where new photos were taken, and guests are told before they upload." : "";
  const challengeNamed = (name: string | null) => challenges.find((challenge) => challenge.name.toLowerCase() === name?.toLowerCase());
  const noSuchChallenge = problem(`There is no challenge with that name. The challenges are: ${challenges.map((challenge) => challenge.name).join("; ") || "none"}.`);

  return [
    {
      name: "cannot_do",
      description: "Use this for each thing the host asked for that no other tool does, such as deleting photos, stopping downloads or changing the text size.",
      properties: { request: { type: "string", description: "What they asked for." } },
      required: ["request"],
      plan: () => problem("You can't do this. Tell the host so, and don't change anything else in its place."),
    },
    {
      name: "set_details",
      description: areDatesFixed(event)
        ? `Change the event's name. ${DATES_FIXED_MESSAGE} They can't be changed.`
        : "Change the event's name, its date or the day it ends. Until the day before the date the event takes only 10 photos, so changing it to today makes room for more now. The expiry date moves with the last day, earlier or later.",
      properties: {
        name: textSchema("The new name. Leave it out to keep the current one.", EVENT_NAME_MAX),
        date: { type: "string", description: "The new date, as YYYY-MM-DD. Leave it out to keep the current one." },
        end_date: { type: "string", description: "The last day of an event that runs for several days, as YYYY-MM-DD. Leave it out to keep the current one. Empty makes it an event on one day." },
      },
      required: [],
      oncePerTurn: true,
      plan: (args) => {
        const name = textArg(args, "name") ?? event.name;
        const date = textArg(args, "date") ?? event.event_date;
        if (!isRealDate(date)) return problem("Give a real date as YYYY-MM-DD.");
        const newEndDate = textArg(args, "end_date");
        const isMovedWithoutEnd = event.end_date !== null && date !== event.event_date && newEndDate === null;
        if (isMovedWithoutEnd) return problem(`Nothing was changed. The event runs from ${event.event_date} to ${event.end_date}. Give the new end_date too, and ask the host if they haven't said.`);
        const dates = parseNewDates(event, date, newEndDate ?? event.end_date ?? "");
        if ("error" in dates) return problem(dates.error);
        return { steps: [save("Update the name and date", `${base}/details`, { name, date, end_date: dates.endDate ?? "" })] };
      },
    },
    {
      name: "set_welcome_note",
      description: "Write the note guests see at the top of the event page, and who it is signed by. Say what the occasion is. An empty note removes it.",
      properties: {
        note: textSchema("The note. Leave it out to keep the current one.", WELCOME_NOTE_MAX),
        signature: textSchema("Who it is from, such as 'Maya & Theo'. Leave it out to keep the current one.", WELCOME_SIGNATURE_MAX),
      },
      required: [],
      oncePerTurn: true,
      plan: (args) => {
        if (textArg(args, "note") === null && textArg(args, "signature") === null) return problem("Give the note, the signature or both.");
        const note = textArg(args, "note") ?? event.welcome_note ?? "";
        const signature = textArg(args, "signature") ?? event.welcome_signature ?? "";
        const label = note === "" ? "Remove the welcome note" : "Write the welcome note";
        return { steps: [save(label, `${base}/welcome`, { note, signature, cover: event.cover_photo_id ?? "" })] };
      },
    },
    {
      name: "add_challenges",
      description: `Add photo challenges: short prompts such as "The first dance" that guests answer with a photo. Make each one about something different. An event can have ${CHALLENGES_MAX} in all.`,
      properties: { challenges: { type: "array", items: { type: "string", maxLength: CHALLENGE_NAME_MAX }, minItems: 1, maxItems: CHALLENGES_MAX } },
      required: ["challenges"],
      plan: (args) => {
        const list = Array.isArray(args.challenges) ? args.challenges : [];
        const names = list.flatMap((name) => (typeof name === "string" && name.trim() !== "" ? name.trim() : []));
        if (names.length === 0) return problem("List at least one challenge.");
        if (names.length > CHALLENGES_MAX) return problem(`An event can have up to ${CHALLENGES_MAX} challenges.`);
        return { steps: names.map((name) => save(`Add the challenge “${name}”`, `${base}/challenges`, { name })) };
      },
    },
    {
      name: "remove_challenge",
      description: "Remove a photo challenge. Photos already added to it are kept.",
      properties: { challenge: { type: "string", description: "The challenge's name, as it is in the settings." } },
      required: ["challenge"],
      plan: (args) => {
        const challenge = challengeNamed(textArg(args, "challenge"));
        if (!challenge) return noSuchChallenge;
        return { steps: [save(`Remove the challenge “${challenge.name}”`, `${base}/challenges/${challenge.id}/remove`, {}, { question: `Remove the challenge “${challenge.name}”?` })] };
      },
    },
    {
      name: "move_challenge",
      description: "Move a photo challenge one place up or down the list.",
      properties: {
        challenge: { type: "string", description: "The challenge's name, as it is in the settings." },
        direction: choiceSchema("Which way to move it.", ["up", "down"]),
      },
      required: ["challenge", "direction"],
      plan: (args) => {
        const challenge = challengeNamed(textArg(args, "challenge"));
        const direction = choiceArg(args, "direction", ["up", "down"]);
        if (!challenge) return noSuchChallenge;
        if (!direction) return problem("The direction must be up or down.");
        return { steps: [save(`Move “${challenge.name}” ${direction}`, `${base}/challenges/${challenge.id}/${direction}`, {})] };
      },
    },
    {
      name: "set_switch",
      description: `Turn one setting on or off. likes and comments: guests can like or comment on photos. just_me: only the host adds photos. approval: the host approves each photo before guests see it. flag_photos: AI hides photos that look inappropriate until the host approves them. faces: guests can find the photos they are in with a selfie. invite_only: only guests invited by email get in.${photoMapLine} These do nothing else: none of them stops downloads, deletes photos or sets a password. Use show_screen for the password and cannot_do for anything missing here.`,
      properties: { setting: choiceSchema("Which setting.", switches), on: { type: "boolean" } },
      required: ["setting", "on"],
      plan: (args) => {
        const setting = choiceArg(args, "setting", switches);
        const { on } = args;
        if (!setting) return problem(`The setting must be one of: ${switches.join(", ")}.`);
        if (typeof on !== "boolean") return problem("Say whether it is on, as true or false.");
        const { path, field, title, onQuestion, offQuestion, isPaidOnly }: Switch = SWITCHES[setting];
        const label = `Turn ${on ? "on" : "off"} ${title}`;
        if (on && isPaidOnly && !isPaid) return needsPaidPlan(label);
        const question = (on ? onQuestion : offQuestion) ?? `${label}?`;
        return { steps: [save(label, `${base}/${path}`, { [field]: on ? "1" : "0" }, { question })] };
      },
    },
    {
      name: "set_reveal",
      description: "Choose when guests see each other's photos: now, at a set time, or never. Guests always see their own.",
      properties: {
        mode: choiceSchema("now, at or never.", REVEAL_MODES),
        time: { type: "string", description: "Only for at: the host's local time, as YYYY-MM-DDTHH:MM. 'The morning after' and 'the next day' mean the day after the event's last day (end_date, or date when that is null), not after today." },
      },
      required: ["mode"],
      oncePerTurn: true,
      plan: (args) => {
        const mode = choiceArg(args, "mode", REVEAL_MODES);
        if (!mode) return problem("The mode must be now, at or never.");
        if (mode !== "now" && !isPaid) return needsPaidPlan("Hide guests’ photos from each other");
        const path = `${base}/reveal`;
        if (mode === "never") return { steps: [save("Keep guests’ photos between them and you", path, { reveal: mode }, { question: "Never show guests each other’s photos?" })] };
        if (mode === "now") return { steps: [save("Show guests’ photos right away", path, { reveal: mode }, { question: "Show guests each other’s photos now?" })] };
        const time = textArg(args, "time");
        const [, date] = LOCAL_TIME.exec(time ?? "") ?? [];
        if (!time || !date || !isRealDate(date)) return problem("Give the time as YYYY-MM-DDTHH:MM.");
        const when = time.replace("T", " at ");
        const question = `Hide guests’ photos from each other until ${when}?`;
        return { steps: [save(`Reveal photos on ${when}`, path, { reveal: mode }, { localTime: { field: "reveal_at", value: time }, question })] };
      },
    },
    {
      name: "set_print_kit_line",
      description: "Set the one line on the printed cards that tells guests what to do. An empty line goes back to the standard one.",
      properties: { line: textSchema("The line.", KIT_LINE_MAX) },
      required: ["line"],
      plan: (args) => {
        const line = textArg(args, "line");
        if (line === null) return problem("Give the line to print.");
        return { steps: [save("Set the line on the print kit", `${base}/kit-line`, { line })] };
      },
    },
    {
      name: "tick_checklist",
      description: "Tick or untick something the host says they have done.",
      properties: { item: choiceSchema("kit: printed the kit. invite: sent the invite message. slideshow: tested the slideshow.", TICKABLE_ITEMS), done: { type: "boolean" } },
      required: ["item", "done"],
      oncePerTurn: true,
      plan: (args) => {
        const item = choiceArg(args, "item", TICKABLE_ITEMS);
        const { done } = args;
        if (!item) return problem(`The item must be one of: ${TICKABLE_ITEMS.join(", ")}.`);
        if (typeof done !== "boolean") return problem("Say whether it is done, as true or false.");
        return { steps: [save(done ? "Tick it off the checklist" : "Untick it on the checklist", `${base}/checklist`, { item, done: done ? "1" : "0" })] };
      },
    },
    {
      name: "invite_guest",
      description: "Email one guest their own link to the event. Only for an address the host gave you.",
      properties: { email: { type: "string" } },
      required: ["email"],
      plan: (args) => {
        const email = emailArg(args);
        if (!email) return problem("Ask the host for the guest's email address.");
        return { steps: [save(`Invite ${email}`, `${base}/invites`, { email }, { question: `Email an invitation to ${email}?` })] };
      },
    },
    {
      name: "remove_guest",
      description: "Take back one guest's invitation, so their own link stops working.",
      properties: { email: { type: "string" } },
      required: ["email"],
      plan: (args) => {
        const email = emailArg(args);
        if (!email) return problem("Ask the host for the guest's email address.");
        if (event.invite_only === 0) return problem("This event isn't invite-only, so anyone with the link can get in and removing one guest wouldn't stop them. Tell the host that.");
        return { steps: [save(`Remove ${email}`, `${base}/invites/remove`, { email }, { question: `Remove ${email}? Their link would stop working.` })] };
      },
    },
    {
      name: "email_zip_link",
      description: "Email the host a link to download every photo as a zip.",
      properties: {},
      required: [],
      plan: () => ({ steps: [save("Email you a zip link", `${base}/download-link`, {}, { question: "Email you a link to download every photo?" })] }),
    },
    {
      name: "show_screen",
      description:
        "Show the host a button for something they have to do themselves: set or remove a password, choose a cover photo, upgrade and pay, extend the event, replace the event link, see the QR code, open the slideshow, copy ready-made invite messages, print the kit, or see the event as a guest.",
      properties: { screen: choiceSchema("Which one.", SCREENS) },
      required: ["screen"],
      plan: (args) => {
        const screen = choiceArg(args, "screen", SCREENS);
        return screen ? screenStep(event, screen) : problem(`The screen must be one of: ${SCREENS.join(", ")}.`);
      },
    },
  ];
}
