export class TookTooLong extends Error {}

// Rejects with `message` when the work hasn't settled in time. The work itself isn't stopped.
export function withinTime<T>(work: Promise<T>, limitMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TookTooLong(message)), limitMs);
  });
  return Promise.race([work, tooLate]).finally(() => clearTimeout(timer));
}

// Runs `work` until one call takes too long. That call and every later one reject, so only one photo ever waits.
export function untilSilent<A extends unknown[], T>(work: (...args: A) => Promise<T>, limitMs: number, stop: () => void): (...args: A) => Promise<T> {
  const message = "went silent";
  let hasGoneSilent = false;
  return async (...args) => {
    if (hasGoneSilent) throw new Error(message);
    let isSettled = false;
    const settled = work(...args).finally(() => { isSettled = true; });
    try {
      return await withinTime(settled, limitMs, message);
    } catch (err) {
      if (!isSettled) {
        hasGoneSilent = true;
        stop();
      }
      throw err;
    }
  };
}
