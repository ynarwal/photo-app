import { clientScriptUrl } from "../core/client-scripts";
import { APP_NAME, wordmark } from "../core/html";
import { doorScene, type LandingSample } from "../features/demo";
import { CHECK_ICON, LINK_ICON, LOCK_ICON, MAIL_ICON, PLUS_ICON } from "../icons";
import { ACCESS } from "./landing-copy";
import { demoHeading, eventScreen, planTag, say } from "./landing-demo";
import { NOT_FOUND_EXPLANATION, NOT_FOUND_LABEL } from "./not-found";

type Way = { value: "link" | "password" | "invite"; label: string; isPaid: boolean; rule: string; guest: string; stranger: string; guestBubble: string; strangerBubble: string };

const WAYS: Way[] = [
  {
    value: "link",
    label: "Link only",
    isPaid: false,
    rule: "Anyone with the link gets in. Nobody else can.",
    guest: "has the link",
    stranger: "guesses at a link",
    guestBubble: `${LINK_ICON}Has the link`,
    strangerBubble: `${LINK_ICON}Guesses a link`,
  },
  {
    value: "password",
    label: "Password",
    isPaid: true,
    rule: "The link isn’t enough. Guests type the password once too.",
    guest: "has the password",
    stranger: "has only the link",
    guestBubble: `${LOCK_ICON}Knows the password`,
    strangerBubble: `${LINK_ICON}Only has the link`,
  },
  {
    value: "invite",
    label: "Invite-only",
    isPaid: true,
    rule: "Each guest gets their own link by email. The event’s link isn’t enough.",
    guest: "has their own link",
    stranger: "has the event’s link",
    guestBubble: `${MAIL_ICON}Has their own link`,
    strangerBubble: `${LINK_ICON}Only has the event’s link`,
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

function passwordGate(sample: LandingSample, typed: string): string {
  return gate("password", say(sample, "name", "b"), formGate("This event is password protected.", "Password", typed, "Continue"));
}

function strangerScreens(sample: LandingSample): string {
  const notFound = `<p class="gate-error">${NOT_FOUND_LABEL}</p><p class="gate-text">${NOT_FOUND_EXPLANATION}</p>`;
  const inviteOnly = formGate("This event is invite-only. Enter your email and we’ll send your personal link if you’re invited.", "Email", "", "Email me my link");
  return gate("link", wordmark(), notFound) + passwordGate(sample, "") + gate("invite", `<b>${APP_NAME}</b>`, inviteOnly);
}

function door(who: "guest" | "stranger", name: string, outcome: string, screen: string): string {
  return `<figure class="door ${who}">
<figcaption><b>${name}</b><span class="outcome">${outcome}</span><span class="because">${eachWay((way) => way[who])}</span></figcaption>
<div class="device" aria-hidden="true"><div class="screen"><div class="frame">${screen}</div></div></div>
</figure>`;
}

function doorView(): string {
  const bubbles = eachWay((way) => `<span class="bubble of-guest">${way.guestBubble}</span><span class="bubble of-stranger">${way.strangerBubble}</span>`);
  return `<div class="door-view" aria-hidden="true">${doorScene()}${bubbles}</div>`;
}

export function accessSection(sample: LandingSample): string {
  const openEvent = `${eventScreen(sample, { count: say(sample, "grid-count", "span", "counter") })}
<div class="bar"><span class="shutter">${PLUS_ICON}</span></div>`;
  return `<section class="access demo" aria-labelledby="access-title" data-nearby-script="${clientScriptUrl("access-demo")}">
${demoHeading({ name: "access", ...ACCESS, lede: say(sample, "lede-access") })}
<div class="tray">
${doorView()}
<div class="ways" role="radiogroup" aria-label="Who can get in">${WAYS.map((way, i) => choice(way, i === 0)).join("")}</div>
<p class="rule">${eachWay((way) => way.rule)}</p>
${door("guest", "A guest", `${CHECK_ICON}Gets in`, openEvent + passwordGate(sample, "••••••••"))}
${door("stranger", "A stranger", `${LOCK_ICON}Stays out`, strangerScreens(sample))}
<p class="demo-news" role="status"></p>
</div>
</section>`;
}
