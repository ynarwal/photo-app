// A lock that only one of this browser's tabs can hold at a time. The browser lets go of it when the tab closes or crashes.
type Release = () => void;

const nothingToRelease: Release = () => {};

function locksOfBrowser(): LockManager | null {
  return "locks" in navigator ? navigator.locks : null;
}

// Null when another tab has it. A browser without locks, or that refuses them, answers as if no other tab did.
export function tryLock(name: string): Promise<Release | null> {
  const locks = locksOfBrowser();
  if (!locks) return Promise.resolve(nothingToRelease);
  return new Promise((resolve) => {
    locks
      .request(name, { ifAvailable: true }, (lock) => (lock ? new Promise<void>(resolve) : resolve(null)))
      .catch(() => resolve(nothingToRelease));
  });
}

// Waits its turn. A phone can put the tab that has the lock to sleep, so after `waitMs` it is taken over.
export function waitForLock(name: string, waitMs: number): Promise<Release> {
  const locks = locksOfBrowser();
  if (!locks) return Promise.resolve(nothingToRelease);
  return new Promise((resolve) => {
    let isHeld = false;
    const hold = () => {
      isHeld = true;
      return new Promise<void>(resolve);
    };
    const wait = new AbortController();
    setTimeout(() => wait.abort(), waitMs);
    locks
      .request(name, { signal: wait.signal }, hold)
      .catch(() => {
        // A lock another tab took over later ends here too, and must not be taken back.
        return isHeld ? undefined : locks.request(name, { steal: true }, hold);
      })
      .catch(() => resolve(nothingToRelease));
  });
}
