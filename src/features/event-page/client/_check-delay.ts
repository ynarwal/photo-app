const BASE_CHECK_MS = 15000;
const MAX_CHECK_MS = 120000;
const EMPTY_CHECKS_BEFORE_SLOWING = 4;

// Wait before the next new-photo check, given how many checks in a row found nothing.
export function checkDelayMs(emptyChecks: number): number {
  const slowSteps = Math.max(0, emptyChecks - EMPTY_CHECKS_BEFORE_SLOWING + 1);
  return Math.min(BASE_CHECK_MS * 2 ** slowSteps, MAX_CHECK_MS);
}
