import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";
import { byId } from "../../../../client/dom/find";
import { isPreparing, type ClipWork } from "../_clip-lane";
import type { Prepared } from "../_prepare";

type SheetItem = { file: File; tile: HTMLElement; prepared: Prepared | null; clip: ClipWork | null; state: string; reason: string; final?: boolean };

type SheetParts<T> = {
  onRetry(item: T): void;
  onRemove(item: T): Promise<void>;
};

// A video shows its still, once there is one.
function pictureOf({ file, prepared, clip }: SheetItem): Blob | null {
  if (clip) return clip.checked?.still.display ?? null;
  return prepared?.original ?? file;
}

function reasonFor(item: SheetItem): string {
  if (item.state === "failed") return "Didn’t upload. " + item.reason;
  if (item.state === "sent") return "Uploaded. It’s in the album, and opens here once your signal is back.";
  if (isPreparing(item)) return "Getting this video ready. After that it uploads by itself.";
  return "Not shared yet. It uploads by itself; it will try again if the connection drops.";
}

// The sheet for one photo or video that isn't shared yet: why, and what the guest can do about it.
export function createUnsentSheet<T extends SheetItem>({ onRetry, onRemove }: SheetParts<T>) {
  const sheet = byId("upload-sheet", HTMLDialogElement);
  const img = byId("unsent-img", HTMLImageElement);
  const reason = byId("unsent-reason");
  const retry = byId("unsent-retry", HTMLButtonElement);
  const remove = byId("unsent-remove", HTMLButtonElement);
  let current: T | null = null;
  let url = "";

  function refresh(item: T): void {
    if (current !== item) return;
    const isFailed = item.state === "failed";
    reason.classList.toggle("failed", isFailed);
    reason.textContent = reasonFor(item);
    retry.hidden = !isFailed || Boolean(item.final);
    remove.hidden = !isFailed;
  }

  function open(item: T): void {
    current = item;
    const picture = pictureOf(item);
    img.hidden = !picture || item.tile.classList.contains("no-preview");
    URL.revokeObjectURL(url);
    url = picture ? URL.createObjectURL(picture) : "";
    img.src = url;
    const kind = item.clip ? "video" : "photo";
    img.alt = item.state === "sent" ? `Your ${kind}` : `Your ${kind}, not shared yet`;
    refresh(item);
    sheet.showModal();
  }

  function closeFor(item: T): void {
    if (current === item) sheet.close();
  }

  sheet.addEventListener("close", () => {
    current = null;
    URL.revokeObjectURL(url);
  });
  byId("upload-close").addEventListener("click", () => sheet.close());
  retry.addEventListener("click", () => {
    const item = current;
    sheet.close();
    if (item) onRetry(item);
  });
  remove.addEventListener("click", () => {
    const item = current;
    if (item) void whileBusy(remove, () => onRemove(item)).then(() => refocusAfterBusy(remove));
  });

  return { open, refresh, closeFor };
}
