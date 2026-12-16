type RevealHost = {
  grid: HTMLElement;
  gridFigures(): HTMLElement[];
  setView(changes: Record<string, string>): Promise<boolean>;
  counter: { setRollSpan(ms: number): void };
};

const REVEAL_SLACK_MS = 1000;
const REVEAL_FADE_MS = 1000;
const MAX_TIMER_MS = 2 ** 31 - 1;

// When the reveal time passes with the page open, other guests' photos fade in tile by tile
export function watchForReveal({ grid, gridFigures, setView, counter }: RevealHost): void {
  async function fillGridAtReveal(): Promise<void> {
    const known = new Set([...grid.querySelectorAll<HTMLElement>("button.open")].map((b) => b.dataset.id));
    counter.setRollSpan(REVEAL_FADE_MS);
    await setView({});
    const fresh = gridFigures().filter((f) => !known.has(f.querySelector<HTMLElement>("button.open")?.dataset.id));
    const delayMs = REVEAL_FADE_MS / Math.max(fresh.length, 1);
    fresh.forEach((f, i) => {
      f.style.setProperty("--reveal-delay", `${Math.round(i * delayMs)}ms`);
      f.classList.add("revealing");
    });
    setTimeout(() => {
      counter.setRollSpan(0);
      for (const f of fresh) f.classList.remove("revealing");
    }, REVEAL_FADE_MS * 2);
  }
  const time = document.querySelector<HTMLTimeElement>("#reveal time[data-reveal-time]");
  if (!time) return;
  const wait = new Date(time.dateTime).getTime() - Date.now() + REVEAL_SLACK_MS;
  if (wait <= 0) return;
  if (wait > MAX_TIMER_MS) return;
  setTimeout(fillGridAtReveal, wait);
}
