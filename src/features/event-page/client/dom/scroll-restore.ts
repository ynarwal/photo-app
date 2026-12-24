import { isBackVisit } from "../../../../client/_history-visit";
import { byId } from "../../../../client/dom/find";
import { historyVisit } from "../../../../client/dom/history-visit";
import { readStored, writeStored } from "../../../../client/_stored";

type ScrollRestoreHost = {
  TOKEN: string;
  grid: HTMLElement;
  pageSize: number;
  // Set while an old copy of the page gets a new grid, which would lose the guest's place.
  newGrid: Promise<void> | null;
  unloaded(): number;
  serverLoaded(): number;
  loadMore(limit?: number): Promise<void>;
};

const SCROLL_SAVE_MS = 200;
const MAX_PAGE_SIZE = 600;

export function setUpScrollRestore({ TOKEN, grid, pageSize, newGrid, unloaded, serverLoaded, loadMore }: ScrollRestoreHost): void {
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
  async function goTo(saved: number): Promise<void> {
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
  async function restoreScroll(): Promise<void> {
    const saved = Number(readStored(() => sessionStorage, SCROLL_KEY));
    if (!isBackVisit(historyVisit()) || !(saved > 0)) return;
    const isInReach = document.documentElement.scrollHeight >= saved + innerHeight;
    if (newGrid !== null && isInReach) scrollTo(0, saved);
    else await goTo(saved);
    if (newGrid === null) return;
    let place = saved;
    const followGuest = () => {
      place = scrollY;
    };
    addEventListener("scroll", followGuest, { passive: true });
    await newGrid;
    removeEventListener("scroll", followGuest);
    await goTo(place);
  }
  restoreScroll();
}
