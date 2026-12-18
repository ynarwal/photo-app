import { clientScriptUrl } from "../core/client-scripts";
import { APP_NAME, escapeHtml, wordmark } from "../core/html";
import { SAMPLES, sampleEvent } from "../features/demo";
import { CHECK_ICON, LOCK_ICON, PLUS_ICON } from "../icons";
import { ACCESS } from "./landing-copy";
import { demoHeading, eventScreen, photoTile, planTag } from "./landing-demo";
import { NOT_FOUND_EXPLANATION, NOT_FOUND_LABEL } from "./not-found";

const GRID_PHOTO_COUNT = 12;

type Way = { value: "link" | "password" | "invite"; label: string; isPaid: boolean; rule: string; guest: string; stranger: string };

const WAYS: Way[] = [
  {
    value: "link",
    label: "Link only",
    isPaid: false,
    rule: "Anyone with the link gets in. Without it, there’s nothing to open.",
    guest: "has the link",
    stranger: "guesses at a link",
  },
  {
    value: "password",
    label: "Password",
    isPaid: true,
    rule: "The link isn’t enough. Guests type the password once too.",
    guest: "has the password",
    stranger: "has only the link",
  },
  {
    value: "invite",
    label: "Invite-only",
    isPaid: true,
    rule: "Each guest gets their own link by email. The event’s link isn’t enough.",
    guest: "has their own link",
    stranger: "has the event’s link",
  },
];

function choice({ value, label, isPaid }: Way, isFirst: boolean): string {
  return `<label><input type="radio" name="access" value="${value}"${isFirst ? " checked" : ""}><span>${label}</span>${planTag(isPaid)}</label>`;
}

function eachWay(text: (way: Way) => string): string {
  return WAYS.map((way) => `<span data-way="${way.value}">${text(way)}</span>`).join("");
}

function gate(way: Way["value"], title: string, body: string): string {
  return `<div class="gate" data-way="${way}"><div class="gate-top">${title}</div>${body}</div>`;
}

function formGate(lead: string, label: string, value: string, button: string): string {
  return `<p class="gate-lead">${lead}</p><p class="gate-label">${label}</p><div class="gate-field">${value}</div><div class="gate-button">${button}</div>`;
}

function passwordGate(typed: string): string {
  const eventName = `<b>${escapeHtml(sampleEvent().name)}</b>`;
  return gate("password", eventName, formGate("This event is password protected.", "Password", typed, "Continue"));
}

function strangerScreens(): string {
  const notFound = `<p class="gate-error">${NOT_FOUND_LABEL}</p><p class="gate-text">${NOT_FOUND_EXPLANATION}</p>`;
  const inviteOnly = formGate("This event is invite-only. Enter your email and we’ll send your personal link if you’re invited.", "Email", "", "Email me my link");
  return gate("link", wordmark(), notFound) + passwordGate("") + gate("invite", `<b>${APP_NAME}</b>`, inviteOnly);
}

function door(who: "guest" | "stranger", name: string, outcome: string, screen: string): string {
  return `<figure class="door ${who}">
<figcaption><b>${name}</b><span class="outcome">${outcome}</span><span class="because">${eachWay((way) => way[who])}</span></figcaption>
<div class="device" aria-hidden="true"><div class="screen"><div class="frame">${screen}</div></div></div>
</figure>`;
}

export function accessSection(): string {
  const photos = SAMPLES.wedding.photos.slice(0, GRID_PHOTO_COUNT);
  const openEvent = `${eventScreen({ count: photos.length, photos: photos.map((photo) => photoTile(photo)).join("") })}
<div class="bar"><span class="shutter">${PLUS_ICON}</span></div>`;
  return `<section class="access demo" aria-labelledby="access-title" data-nearby-script="${clientScriptUrl("access-demo")}">
${demoHeading({ name: "access", ...ACCESS })}
<div class="tray">
<div class="ways" role="radiogroup" aria-label="Who can get in">${WAYS.map((way, i) => choice(way, i === 0)).join("")}</div>
<p class="rule">${eachWay((way) => way.rule)}</p>
${door("guest", "A guest", `${CHECK_ICON}Gets in`, openEvent + passwordGate("••••••••"))}
${door("stranger", "A stranger", `${LOCK_ICON}Stays out`, strangerScreens())}
<p class="demo-news" role="status"></p>
</div>
</section>`;
}
