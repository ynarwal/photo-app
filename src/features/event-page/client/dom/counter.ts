import { counterRoll } from "../../../../client/_counter-roll";

export function createCounter(counter: HTMLElement): { set(n: number): void; setRollSpan(ms: number): void } {
  const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");
  let shown = Number(counter.textContent);
  let rolling = 0;
  function showCounter(n: number): void {
    shown = n;
    counter.textContent = String(n).padStart(3, "0");
    counter.setAttribute("aria-label", n + (n === 1 ? " photo" : " photos"));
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
