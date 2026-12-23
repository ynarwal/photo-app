import { find } from "../../../client/dom/find";
import { movedBy, reachedDiscount, sliderText } from "./_pack-picker";

const ANNOUNCE_AFTER_MS = 400;

const picker = find(document, ".picker", HTMLFormElement);
const counts = [...picker.querySelectorAll<HTMLInputElement>('input[name="events"]')];
const last = counts.length - 1;
const range = find(picker, "#pack-count", HTMLInputElement);
const output = find(picker, "output");
const less = find(picker, ".less");
const more = find(picker, ".more");
const announcement = find(picker, ".settled-quote");
const discounts = [...picker.querySelectorAll<HTMLElement>(".ladder button")].map((button) => ({ button, from: Number(button.dataset.from), percent: Number(button.dataset.percent) }));

let announceTimer = 0;

const place = () => Math.max(0, counts.findIndex((count) => count.checked));

function show(): void {
  const current = place();
  const events = Number(counts[current]?.value);
  const reached = reachedDiscount(events, discounts);
  range.value = String(current);
  range.style.setProperty("--done", `${(current / last) * 100}%`);
  range.setAttribute("aria-valuetext", sliderText(events, reached?.percent ?? 0));
  output.textContent = String(events);
  less.setAttribute("aria-disabled", String(current === 0));
  more.setAttribute("aria-disabled", String(current === last));
  for (const discount of discounts) discount.button.setAttribute("aria-pressed", String(discount === reached));
}

function announce(): void {
  const quote = [...picker.querySelectorAll<HTMLElement>(".quote")].find((candidate) => candidate.checkVisibility());
  announcement.textContent = quote?.textContent ?? "";
}

function announceSoon(): void {
  clearTimeout(announceTimer);
  announceTimer = setTimeout(announce, ANNOUNCE_AFTER_MS);
}

function pick(wanted: number): void {
  const count = counts[wanted];
  if (!count) return;
  count.checked = true;
  show();
  count.dispatchEvent(new Event("change", { bubbles: true }));
}

less.addEventListener("click", () => pick(movedBy(place(), -1, last)));
more.addEventListener("click", () => pick(movedBy(place(), 1, last)));
range.addEventListener("input", () => pick(Number(range.value)));
for (const { button, from } of discounts) button.addEventListener("click", () => pick(counts.findIndex((count) => Number(count.value) === from)));
picker.addEventListener("change", announceSoon);
// The browser puts the last choice back when someone returns from Stripe with the back button.
addEventListener("pageshow", show);

for (const control of picker.querySelectorAll<HTMLButtonElement | HTMLInputElement>(".count-slider :disabled")) control.disabled = false;
picker.classList.add("scripted");
show();
