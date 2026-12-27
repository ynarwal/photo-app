import { byId } from "../../../../client/dom/find";
import type { Prepared } from "../_prepare";

type SheetItem = { file: File; tile: HTMLElement; prepared: Prepared | null; state: string; reason: string; final?: boolean };

type SheetParts<T> = {
  onRetry(item: T): void;
  onRemove(item: T): void;
};

function reasonFor(item: SheetItem): string {
  if (item.state === "failed") return "Didn’t upload. " + item.reason;
  if (item.state === "sent") return "Uploaded. It’s in the album, and opens here once your signal is back.";
  return "Not shared yet. It uploads by itself; it will try again if the connection drops.";
}

// The sheet for one photo that isn't shared yet: why, and what the guest can do about it.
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
    img.hidden = item.tile.classList.contains("no-preview");
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(item.prepared?.original ?? item.file);
    img.src = url;
    img.alt = item.state === "sent" ? "Your photo" : "Your photo, not shared yet";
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
    if (current) onRemove(current);
  });

  return { open, refresh, closeFor };
}
