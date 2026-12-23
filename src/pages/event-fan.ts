import { clientScriptUrl } from "../core/client-scripts";
import { escapeHtml, safeHtml, type SafeHtml } from "../core/html";
import { photoAt, type SampleKind } from "../features/demo";
import { START_PACK } from "../features/plans";
import { landingSample } from "./landing-demo";

type FanEvent = { name: string; kind: SampleKind; photo: number };

const EVENTS: FanEvent[] = [
  { name: "Fun run", kind: "race", photo: 0 },
  { name: "Launch", kind: "conference", photo: 0 },
  { name: "Open day", kind: "street", photo: 1 },
  { name: "Team trip", kind: "trip", photo: 7 },
  { name: "Street party", kind: "street", photo: 7 },
  { name: "Gala", kind: "wedding", photo: 9 },
  { name: "Workshop", kind: "conference", photo: 5 },
  { name: "Race day", kind: "race", photo: 3 },
  { name: "Market", kind: "street", photo: 2 },
  { name: "Awards", kind: "work", photo: 0 },
];

// A new pack as cards in a fan. Tapping a card uses it or puts it back, once the script is here.
export function eventFan(): SafeHtml {
  const bought = START_PACK.events;
  const left = safeHtml`<p class="left-count" role="status"><b>${text(bought)}</b> events, ready to use</p>`;
  const cards = EVENTS.map(eventCard).reduce((all, card) => safeHtml`${all}${card}`);
  return safeHtml`<div class="pack-fan" style="--n:${text(bought)}" data-nearby-script="${text(clientScriptUrl("event-fan"))}">${cards}${left}</div>`;
}

function eventCard({ name, kind, photo }: FanEvent, i: number): SafeHtml {
  const isDealt = i < START_PACK.events;
  const picture = photoAt(landingSample(kind), `${photo}/thumb`);
  return safeHtml`<button type="button" class="event-card" style="--i:${text(i)}" aria-pressed="false" disabled${isDealt ? safeHtml`` : safeHtml` hidden`}><img src="${text(picture)}" alt="" loading="lazy"><span>${text(name)} <small>Ready</small></span></button>`;
}

function text(value: string | number): SafeHtml {
  return escapeHtml(String(value));
}
