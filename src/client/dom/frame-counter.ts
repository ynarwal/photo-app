const COUNTER_STEP_MS = 180;
const COUNTER_MAX_STEPS = 5;

export function setUpFrameCounter(): (n: number) => void {
  const frameCounter = document.getElementById("frame-counter")!;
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
    if (REDUCED_MOTION.matches || n <= counterShown || n - counterShown > COUNTER_MAX_STEPS) {
      showFrameCounter(n);
      return;
    }
    counterRolling = setInterval(() => {
      showFrameCounter(counterShown + 1);
      if (counterShown >= n) clearInterval(counterRolling);
    }, COUNTER_STEP_MS);
  }
  return setFrameCounter;
}
