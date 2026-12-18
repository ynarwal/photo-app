import { byId } from "../../../../client/dom/find";
import { counterRoll } from "../../../../client/_counter-roll";

export function setUpFrameCounter(): (n: number) => void {
  const frameCounter = byId("frame-counter");
  const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");
  let counterShown = 0;
  let counterRolling: ReturnType<typeof setInterval> | undefined;
  function showFrameCounter(n: number) {
    counterShown = n;
    frameCounter.hidden = false;
    frameCounter.textContent = String(n).padStart(3, "0");
    frameCounter.setAttribute("aria-label", n + (n === 1 ? " photo" : " photos"));
  }
  function setFrameCounter(n: number) {
    clearInterval(counterRolling);
    const roll = counterRoll(counterShown, n, REDUCED_MOTION.matches, 0);
    if (roll.kind === "jump") {
      showFrameCounter(n);
      return;
    }
    counterRolling = setInterval(() => {
      showFrameCounter(counterShown + 1);
      if (counterShown >= n) clearInterval(counterRolling);
    }, roll.stepMs);
  }
  return setFrameCounter;
}
