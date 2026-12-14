const COUNTER_STEP_MS = 180;
const COUNTER_MAX_STEPS = 5;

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
    if (rollSpanMs > 0 && !REDUCED_MOTION.matches && n > shown) {
      const stepMs = Math.max(10, rollSpanMs / (n - shown));
      rolling = setInterval(() => {
        showCounter(shown + 1);
        if (shown >= n) clearInterval(rolling);
      }, stepMs);
      return;
    }
    if (REDUCED_MOTION.matches || n <= shown || n - shown > COUNTER_MAX_STEPS) {
      showCounter(n);
      return;
    }
    rolling = setInterval(() => {
      showCounter(shown + 1);
      if (shown >= n) clearInterval(rolling);
    }, COUNTER_STEP_MS);
  }
  return {
    set: setCounter,
    setRollSpan: (ms) => {
      rollSpanMs = ms;
    },
  };
}
