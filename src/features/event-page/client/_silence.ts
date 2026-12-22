export type SilenceWatch = { heard(): void; tick(): "waiting" | "silent" | "too long" };

// Counts ticks instead of reading a clock, so the time a phone spends asleep doesn't count.
export function createSilenceWatch({ silentTicks, mostTicks }: { silentTicks: number; mostTicks: number }): SilenceWatch {
  let ticks = 0;
  let lastHeard = 0;
  return {
    heard() {
      lastHeard = ticks;
    },
    tick() {
      ticks++;
      if (ticks >= mostTicks) return "too long";
      return ticks - lastHeard >= silentTicks ? "silent" : "waiting";
    },
  };
}
