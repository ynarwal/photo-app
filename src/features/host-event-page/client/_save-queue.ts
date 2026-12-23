type SaveQueue = { add(job: () => Promise<void>): void; waiting(): number; whenEmpty(): Promise<void> };

export function saveQueue(onBroken: (error: unknown) => void): SaveQueue {
  let last: Promise<void> = Promise.resolve();
  let waiting = 0;
  return {
    add(job) {
      waiting += 1;
      const run = () => {
        waiting -= 1;
        return job();
      };
      last = last.then(run).catch(onBroken);
    },
    waiting: () => waiting,
    async whenEmpty() {
      let seen: Promise<void> | null = null;
      while (seen !== last) {
        seen = last;
        await seen;
      }
    },
  };
}
