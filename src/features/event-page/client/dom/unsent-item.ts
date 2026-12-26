import { find } from "../../../../client/dom/find";
import { isVideo } from "../_clip-file";
import { newClip, type ClipWork } from "../_clip-lane";
import { NOT_READY, type Readiness } from "../_ready-photos";
import { tileLook, type UploadState } from "../_tile-state";
import { buildTile } from "./upload-tile";

// A photo or video that is in the grid but not shared yet. `clip` is null for a photo.
export type Item = Readiness & {
  file: File;
  album: string;
  sharesLocation: boolean;
  id: IDBValidKey | undefined;
  clip: ClipWork | null;
  tile: HTMLElement;
  open: HTMLButtonElement;
  img: HTMLImageElement;
  badge: HTMLElement;
  state: UploadState;
  attempts: number;
  reason: string;
  timer: number;
  thumbUrl: string;
  final?: boolean;
  refused?: boolean;
  limited?: boolean;
  full?: boolean;
  notStarted?: boolean;
  isReported?: boolean;
  needsName?: boolean;
};

export type Picked = Pick<Item, "file" | "album" | "sharesLocation" | "id">;

export function createItem(picked: Picked): Item {
  const clip = isVideo(picked.file) ? newClip() : null;
  return { ...picked, clip, ...buildTile(picked.file, picked.album), state: "waiting", attempts: 0, reason: "", timer: 0, thumbUrl: "", ...NOT_READY };
}

export function showState(item: Item, state: UploadState): void {
  item.state = state;
  const look = tileLook(item);
  item.tile.dataset.state = look.state;
  item.badge.setAttribute("aria-label", look.label);
}

export function showProgress(item: Item, pct: number): void {
  find(item.badge, ".ring", SVGElement).setAttribute("stroke-dasharray", pct + " " + (100 - pct));
  const isOnItsWay = tileLook(item).state !== "preparing";
  item.tile.style.setProperty("--p", isOnItsWay ? String(pct / 100) : "0");
}

export function showThumb(item: Item): void {
  const thumb = item.clip ? item.clip.checked?.still.thumb : item.prepared?.thumb;
  if (item.thumbUrl || !thumb) return;
  item.thumbUrl = URL.createObjectURL(thumb);
  item.img.src = item.thumbUrl;
}

// The grid keeps showing a sent file's picture until the server's thumbnail loads, so the address passes to it. Empty when there is none to show.
export function handOverThumb(item: Item): string {
  const url = item.tile.classList.contains("no-preview") ? "" : item.thumbUrl;
  if (url) item.thumbUrl = "";
  return url;
}
