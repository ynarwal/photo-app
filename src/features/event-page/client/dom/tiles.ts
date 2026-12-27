import { find } from "../../../../client/dom/find";
import { photoAlt } from "../../../../core/comment-format";

// The server doesn't know the guest's time zone, so the time joins the alt text here.
export function labelTiles(tiles: Iterable<Element>): void {
  for (const tile of tiles) {
    for (const button of tile.querySelectorAll<HTMLElement>("button.open")) {
      const img = button.querySelector("img");
      if (img) img.alt = photoAlt(button.dataset.name ?? "", Number(button.dataset.at));
    }
  }
}

export function setLikeLabel(figure: HTMLElement): void {
  const like = find(figure, "button.like");
  const button = find(figure, "button.open");
  const count = Number(find(like, ".n").textContent!.replace(/,/g, ""));
  like.setAttribute("aria-label", `Like photo by ${button.dataset.name}, ` + count + (count === 1 ? " like" : " likes"));
}

// Tiles that arrive after the page loaded come from the server's Tile, like every other tile.
// Null when the server never sent them, which says nothing about whether the photos are there.
const TILE_RETRY_WAITS_MS = [0, 1000, 3000];
export async function fetchTiles(ids: string[]): Promise<Map<string, HTMLElement> | null> {
  const tiles = new Map<string, HTMLElement>();
  if (ids.length === 0) return tiles;
  const url = new URL(location.href);
  url.hash = "";
  url.searchParams.set("fragment", "1");
  url.searchParams.set("ids", ids.join(","));
  for (const waitMs of TILE_RETRY_WAITS_MS) {
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    const res = await fetch(url).catch(() => null);
    if (!res || !res.ok) continue;
    const page = document.createElement("template");
    page.innerHTML = await res.text();
    for (const figure of page.content.querySelectorAll<HTMLElement>("#grid > figure")) {
      tiles.set(find(figure, "button.open").dataset.id!, figure);
    }
    return tiles;
  }
  return null;
}

const FIRST_RETRY_MS = 15_000;
const LONGEST_RETRY_MS = 120_000;
export async function fetchTileUntilShown(id: string, isShown: (id: string) => boolean): Promise<HTMLElement | undefined> {
  for (let waitMs = FIRST_RETRY_MS; !isShown(id); waitMs = Math.min(waitMs * 2, LONGEST_RETRY_MS)) {
    const tiles = await fetchTiles([id]);
    if (tiles) return tiles.get(id);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  return undefined;
}
