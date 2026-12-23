import { clientScriptUrl } from "../core/client-scripts";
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

// A pack as cards in a fan, the first one used. Tapping a card uses it or puts it back, once the script is here.
export function eventFan(): string {
  const bought = START_PACK.events;
  const cards = EVENTS.map(({ name, kind, photo }, i) => {
    const isUsed = i === 0;
    const picture = photoAt(landingSample(kind), `${photo}/thumb`);
    return `<button type="button" class="event-card" style="--i:${i}" aria-pressed="${isUsed}" disabled${i < bought ? "" : " hidden"}><img src="${picture}" alt="" loading="lazy"><span>${name} <small>${isUsed ? "In use" : "Ready"}</small></span></button>`;
  }).join("");
  return `<div class="pack-fan" style="--n:${bought}" data-nearby-script="${clientScriptUrl("event-fan")}">${cards}<p class="left-count" role="status"><b>${bought - 1}</b> of ${bought} left to use</p></div>`;
}
