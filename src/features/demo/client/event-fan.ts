import { find } from "../../../client/dom/find";
import { cardsShown, useOf, wordsAfterLeft } from "./_event-fan";

const SEEN = 0.6;
const OPENS_AFTER_MS = 300;

const fan = find(document, ".pack-fan");
const cards = [...fan.querySelectorAll<HTMLButtonElement>(".event-card")];
const count = find(fan, ".left-count");
// On the organisers page the fan holds as many events as the picker beside it.
const picker = document.querySelector<HTMLFormElement>(".picker");
let bought = Number(fan.style.getPropertyValue("--n"));

function use(card: HTMLButtonElement, isUsed: boolean): void {
  card.setAttribute("aria-pressed", String(isUsed));
  find(card, "small").textContent = useOf(isUsed);
}

function countLeft(): void {
  const used = cards.filter((card) => card.getAttribute("aria-pressed") === "true").length;
  const left = document.createElement("b");
  left.textContent = String(bought - used);
  count.replaceChildren(left, wordsAfterLeft(bought, used));
}

function deal(): void {
  const shown = cardsShown(bought, fan.clientWidth);
  fan.style.setProperty("--n", String(shown));
  cards.forEach((card, i) => {
    card.hidden = i >= shown;
    if (card.hidden) use(card, false);
  });
  countLeft();
}

function followPicker(): void {
  const picked = Number(picker?.querySelector<HTMLInputElement>('[name="events"]:checked')?.value);
  if (!picked || picked === bought) return;
  bought = picked;
  deal();
}

for (const card of cards) {
  card.disabled = false;
  card.addEventListener("click", () => {
    use(card, card.getAttribute("aria-pressed") !== "true");
    countLeft();
  });
}
picker?.addEventListener("change", followPicker);
addEventListener("pageshow", followPicker);
new ResizeObserver(deal).observe(fan);
followPicker();

const seen = new IntersectionObserver(([entry]) => {
  if (!entry?.isIntersecting) return;
  seen.disconnect();
  setTimeout(() => fan.classList.add("open"), OPENS_AFTER_MS);
}, { threshold: SEEN });
seen.observe(fan);
