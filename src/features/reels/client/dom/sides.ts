import { byId, find } from "../../../../client/dom/find";
import { setUpStrip } from "../../../../client/dom/strip";
import { loadUntil, neighbour } from "../../../../client/dom/tile-order";
import { clipFit } from "../_playback";
import { reelFromTile } from "./tiles";

type SideTiles = { previous: HTMLElement | null; next: HTMLElement | null };
type SidesHost = {
  stillUrl(id: string): string;
  screen(): { width: number; height: number };
  onStep(tile: HTMLElement): void;
};

const NONE: SideTiles = { previous: null, next: null };

// The photo or video on each side of the clip on screen, in the grid's order.
export function createSides(host: SidesHost) {
  const strip = byId("reels-strip");
  const previousSlide = byId("reels-before");
  const slides = { previous: previousSlide, next: byId("reels-after") };
  const buttons = { previous: byId("reels-left"), next: byId("reels-right") };
  const grid = byId("grid");
  let tiles = NONE;
  let aroundId: string | null = null;
  // The grid, or another list the clip was opened from, such as the photos a guest is in.
  let list: HTMLElement = grid;

  function centre(): void {
    strip.scrollLeft = previousSlide.hidden ? 0 : strip.clientWidth;
  }

  function showSlide(side: keyof SideTiles): void {
    const tile = tiles[side];
    slides[side].hidden = !tile;
    buttons[side].hidden = !tile;
    if (tile) slides[side].dataset.fit = tile.dataset.clip === undefined ? "contain" : clipFit(reelFromTile(tile), host.screen());
    const still = find(slides[side], "img", HTMLImageElement);
    const url = tile && host.stillUrl(tile.dataset.id ?? "");
    if (still.getAttribute("src") === url) return;
    // Without this, a slow still shows the one that was there before it.
    still.removeAttribute("src");
    if (url) still.src = url;
  }

  function step(delta: 1 | -1): void {
    const tile = delta < 0 ? tiles.previous : tiles.next;
    centre();
    if (tile) host.onStep(tile);
  }

  setUpStrip({ stage: strip, hasPrevious: () => !previousSlide.hidden, step });
  buttons.previous.addEventListener("click", () => step(-1));
  buttons.next.addEventListener("click", () => step(1));

  function show(next: SideTiles): void {
    const hadPrevious = !previousSlide.hidden;
    const { scrollLeft } = strip;
    tiles = next;
    showSlide("previous");
    showSlide("next");
    const shift = Number(!previousSlide.hidden) - Number(hadPrevious);
    // A slide that comes or goes on the left would otherwise move the clip from under the finger.
    if (shift !== 0) strip.scrollLeft = scrollLeft + shift * strip.clientWidth;
  }

  function tilesAround(id: string): SideTiles {
    const figure = list.querySelector(`button.open[data-id="${CSS.escape(id)}"]`)?.closest("figure");
    if (!figure) return NONE;
    return { previous: neighbour(figure, "previousElementSibling"), next: neighbour(figure, "nextElementSibling") };
  }

  return {
    step,
    centre,
    follow(tile: HTMLElement): void {
      list = tile.closest("figure")?.parentElement ?? grid;
    },
    async showAround(id: string): Promise<void> {
      aroundId = id;
      const around = tilesAround(id);
      show(around);
      if (around.next || list !== grid) return;
      // Swiping up can pass the last tile the grid has loaded.
      await loadUntil(() => aroundId !== id || tilesAround(id).next !== null, window.viewerHost);
      if (aroundId === id) show(tilesAround(id));
    },
    clear(): void {
      aroundId = null;
      show(NONE);
    },
  };
}
