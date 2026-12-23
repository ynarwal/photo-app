import { byId } from "../../../../client/dom/find";
import { readStored, writeStored } from "../../../../client/_stored";

type ScrollRestoreHost = {
  TOKEN: string;
  grid: HTMLElement;
  pageSize: number;
  unloaded(): number;
  serverLoaded(): number;
  loadMore(limit?: number): Promise<void>;
};

const SCROLL_SAVE_MS = 200;
const MAX_PAGE_SIZE = 600;

export function setUpScrollRestore({ TOKEN, grid, pageSize, unloaded, serverLoaded, loadMore }: ScrollRestoreHost): void {
  const SCROLL_KEY = "scroll-" + TOKEN;
  let scrollTimer = 0;
  history.scrollRestoration = "manual";
  function saveScroll(): void {
    writeStored(() => sessionStorage, SCROLL_KEY, String(Math.round(scrollY)));
  }
  addEventListener("pagehide", saveScroll);
  addEventListener(
    "scroll",
    () => {
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(saveScroll, SCROLL_SAVE_MS);
    },
    { passive: true },
  );
  async function restoreScroll(): Promise<void> {
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const isBack = navigation?.type === "back_forward";
    const saved = Number(readStored(() => sessionStorage, SCROLL_KEY));
    if (!isBack || !(saved > 0)) return;
    const WATCHER_MARGIN_SCREENS = 2;
    const missingHeight = saved + innerHeight * (1 + WATCHER_MARGIN_SCREENS) - document.documentElement.scrollHeight;
    const tile = grid.querySelector("figure");
    const columns = getComputedStyle(byId("roll")).gridTemplateColumns.split(" ").length;
    const tileHeight = tile?.getBoundingClientRect().height ?? 0;
    if (unloaded() > 0 && missingHeight > 0 && tileHeight > 0) {
      const wanted = Math.ceil(missingHeight / tileHeight) * columns;
      await loadMore(Math.min(Math.max(wanted, pageSize), MAX_PAGE_SIZE));
    }
    while (unloaded() > 0 && document.documentElement.scrollHeight < saved + innerHeight) {
      const before = serverLoaded();
      await loadMore();
      if (serverLoaded() === before) break;
    }
    scrollTo(0, saved);
  }
  restoreScroll();
}
