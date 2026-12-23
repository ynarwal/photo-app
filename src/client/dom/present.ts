import { confettiStyles } from "../_confetti";
import { find } from "./find";

const OPENS_AFTER_MS = 500;
const SEEN = 0.6;

export type ShowPresent = (isOpen: boolean) => void;

// A tap opens the present and wraps it again. The answer does the same for a script.
export function wirePresent(present: HTMLElement): ShowPresent {
  const button = find(present, ".wrapping", HTMLButtonElement);
  for (const style of confettiStyles()) {
    const bit = document.createElement("span");
    bit.className = "bit";
    bit.style.cssText = style;
    button.before(bit);
  }
  const show = (isOpen: boolean) => {
    present.classList.toggle("open", isOpen);
    button.setAttribute("aria-label", isOpen ? "Wrap the present again" : "Open the present");
  };
  button.addEventListener("click", () => show(!present.classList.contains("open")));
  return show;
}

export function openOnceSeen(present: HTMLElement, show: ShowPresent): void {
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry?.isIntersecting) return;
    observer.disconnect();
    setTimeout(() => show(true), OPENS_AFTER_MS);
  }, { threshold: SEEN });
  observer.observe(present);
}
