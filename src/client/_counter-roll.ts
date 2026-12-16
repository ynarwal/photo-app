const COUNTER_STEP_MS = 180;
const COUNTER_MAX_STEPS = 5;
const MIN_SPAN_STEP_MS = 10;

export type CounterRoll = { kind: "jump" } | { kind: "roll"; stepMs: number };

export function counterRoll(shown: number, next: number, reducedMotion: boolean, rollSpanMs: number): CounterRoll {
  const isGoingUp = next > shown;
  if (rollSpanMs > 0 && !reducedMotion && isGoingUp) {
    return { kind: "roll", stepMs: Math.max(MIN_SPAN_STEP_MS, rollSpanMs / (next - shown)) };
  }
  const isSmallStep = next - shown <= COUNTER_MAX_STEPS;
  if (reducedMotion || !isGoingUp || !isSmallStep) return { kind: "jump" };
  return { kind: "roll", stepMs: COUNTER_STEP_MS };
}
