import { byId, find } from "../../../../client/dom/find";
import { countText } from "../_reel-words";
import type { Reel } from "../_reel-list";

function tilesOf(id: string): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(`button.open[data-id="${CSS.escape(id)}"]`)];
}

export function tileOf(id: string): HTMLElement | null {
  return tilesOf(id)[0] ?? null;
}

function numberIn(element: Element | null | undefined): number {
  return Number((element?.textContent ?? "0").replace(/,/g, ""));
}

// What the tile knows, so the clip opens before the feed has answered.
export function reelFromTile(button: HTMLElement): Reel {
  const figure = button.closest("figure");
  const like = figure?.querySelector("button.like");
  const still = button.querySelector("img");
  return {
    id: button.dataset.id ?? "",
    point: "",
    name: button.dataset.name ?? "",
    at: Number(button.dataset.taken ?? button.dataset.at),
    ms: Number(button.dataset.clip),
    width: Number(button.dataset.w) || still?.naturalWidth || null,
    height: Number(button.dataset.h) || still?.naturalHeight || null,
    bytes: null,
    saveName: button.dataset.saveName ?? "",
    likes: numberIn(like?.querySelector(".n")),
    comments: Number(figure?.dataset.comments ?? 0),
    liked: like?.getAttribute("aria-pressed") === "true",
    mine: figure?.dataset.mine === "1",
    pending: figure?.dataset.pending === "1",
    reported: false,
  };
}

export function syncTiles({ id, liked, likes, comments }: Reel): void {
  for (const button of tilesOf(id)) {
    const figure = button.closest("figure");
    if (!figure) continue;
    figure.dataset.comments = String(comments);
    const like = figure.querySelector("button.like");
    if (!like) continue;
    like.setAttribute("aria-pressed", String(liked));
    find(like, ".n").textContent = countText(likes);
    window.viewerHost.setLikeLabel(figure);
  }
}

export function removeTiles(id: string): void {
  const isInGrid = byId("grid").querySelector(`button.open[data-id="${CSS.escape(id)}"]`) !== null;
  for (const button of tilesOf(id)) button.closest("figure")?.remove();
  if (!isInGrid) return;
  const gridEnd = byId("grid-end");
  gridEnd.dataset.clips = String(Math.max(0, Number(gridEnd.dataset.clips) - 1));
  window.viewerHost.photoDeleted();
}

export function focusTile(id: string): void {
  const button = tileOf(id);
  if (!button) {
    document.getElementById("add")?.focus({ preventScroll: true });
    return;
  }
  const { top, bottom } = button.getBoundingClientRect();
  const isOnScreen = top >= 0 && bottom <= innerHeight;
  if (!isOnScreen) button.scrollIntoView({ block: "center", behavior: "instant" });
  button.focus({ preventScroll: true });
}
