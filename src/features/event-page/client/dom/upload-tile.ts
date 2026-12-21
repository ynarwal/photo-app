import { find } from "../../../../client/dom/find";

const CLOUD_SVG =
  '<svg viewBox="0 0 28 28" aria-hidden="true"><circle class="ring" cx="14" cy="14" r="12.5" pathLength="100" stroke-dasharray="0 100"/><g transform="translate(4 4.5) scale(.8)"><path d="M6.5 19a4.5 4.5 0 0 1-.4-8.98A6 6 0 0 1 17.7 9.5 4.8 4.8 0 0 1 17.5 19z"/><path class="slash" d="M3 3l18 18"/></g></svg>';

export function showProgress({ tile, badge }: { tile: HTMLElement; badge: HTMLElement }, pct: number): void {
  find(badge, ".ring", SVGElement).setAttribute("stroke-dasharray", pct + " " + (100 - pct));
  tile.style.setProperty("--p", String(pct / 100));
}

export function buildTile(file: File, album: string): { tile: HTMLElement; open: HTMLButtonElement; img: HTMLImageElement; badge: HTMLElement } {
  const tile = document.createElement("div");
  tile.className = "uploading";
  tile.dataset.album = album;
  const open = document.createElement("button");
  open.type = "button";
  open.className = "local";
  open.setAttribute("aria-label", "View photo " + file.name);
  const img = document.createElement("img");
  img.alt = "";
  const badge = document.createElement("span");
  badge.className = "cloud";
  badge.setAttribute("role", "img");
  badge.innerHTML = CLOUD_SVG;
  const filename = document.createElement("span");
  filename.className = "filename";
  filename.textContent = file.name;
  img.addEventListener("error", () => tile.classList.add("no-preview"));
  img.addEventListener("load", () => tile.classList.remove("no-preview"));
  open.append(img, filename);
  tile.append(open, badge);
  return { tile, open, img, badge };
}
