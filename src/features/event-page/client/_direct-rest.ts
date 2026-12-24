export const FIRST_REST_MS = 30_000;
export const LONGEST_REST_MS = 10 * 60_000;

// After a failure, photos go through the server for a while before storage is tried again.
// The rest doubles with each failure in a row, because a network that blocks storage would fail every time.
export function createDirectRest() {
  let failuresInARow = 0;
  let restsUntil = 0;
  const isResting = (now: number) => now < restsUntil;
  return {
    isResting,
    failed(now: number) {
      if (isResting(now)) return;
      restsUntil = now + Math.min(LONGEST_REST_MS, FIRST_REST_MS * 2 ** failuresInARow);
      failuresInARow++;
    },
    worked() {
      failuresInARow = 0;
      restsUntil = 0;
    },
  };
}
