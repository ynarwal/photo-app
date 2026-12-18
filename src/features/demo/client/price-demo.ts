import { parseTiers, priceView } from "./_price-demo";
import { find } from "./dom/find";

const section = find<HTMLElement>(document, "section.pricing");
const slider = find<HTMLInputElement>(section, "input[type=range]");
const rows = [...section.querySelectorAll<HTMLElement>(".price-list li")];
const doorway = [...section.querySelectorAll<HTMLElement>("[data-guest]")];
const news = find<HTMLElement>(section, ".demo-news");
const stops = (slider.dataset.stops ?? "").split(",").map(Number);
const tiers = parseTiers(rows.map((row) => ({ guests: Number(row.dataset.guests), price: find(row, ".price").textContent ?? "", terms: row.dataset.terms ?? "" })));

let wasPastFree = false;

function show(): void {
  const guests = stops[slider.valueAsNumber] ?? 1;
  const view = priceView(guests, tiers);
  find(section, ".now-guests").textContent = String(guests);
  find(section, ".now-price").textContent = view.tier.price;
  find(section, ".now-terms").textContent = view.tier.terms;
  find(section, ".door-says").textContent = view.door;
  find(section, ".more-held").textContent = `+${view.heldGuests - 1}`;
  slider.setAttribute("aria-valuetext", view.spoken);
  for (const guest of doorway) guest.toggleAttribute("data-in", Number(guest.dataset.guest) <= guests);
  for (const row of rows) {
    if (Number(row.dataset.guests) === view.tier.guests) row.setAttribute("aria-current", "true");
    else row.removeAttribute("aria-current");
  }
  if (view.isPastFree !== wasPastFree) news.textContent = view.door;
  wasPastFree = view.isPastFree;
}

slider.addEventListener("input", show);
show();
