import { counterRoll } from "../../../../client/_counter-roll";

export function createCounter(counter: HTMLElement): { set(n: number): void; setRollSpan(ms: number): void } {
  const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");
  const countWord = document.querySelector("#top .count-word");
  let shown = Number(counter.textContent);
  let rolling = 0;
  function showCounter(n: number): void {
    shown = n;
    counter.textContent = String(n).padStart(3, "0");
    const word = n === 1 ? "photo" : "photos";
    counter.setAttribute("aria-label", `${n} ${word}`);
    if (countWord) countWord.textContent = word;
  }
  let rollSpanMs = 0;
  function setCounter(n: number): void {
    clearInterval(rolling);
    const roll = counterRoll(shown, n, REDUCED_MOTION.matches, rollSpanMs);
    if (roll.kind === "jump") {
      showCounter(n);
      return;
    }
    rolling = setInterval(() => {
      showCounter(shown + 1);
      if (shown >= n) clearInterval(rolling);
    }, roll.stepMs);
  }
  return {
    set: setCounter,
    setRollSpan: (ms) => {
      rollSpanMs = ms;
    },
  };
}
