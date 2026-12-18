import type { Prepared } from "../_prepare";

type SheetItem = { file: File; tile: HTMLElement; prepared: Prepared | null; state: string; reason: string; final?: boolean };

type SheetParts<T> = {
  sheet: HTMLDialogElement;
  img: HTMLImageElement;
  reason: HTMLElement;
  retry: HTMLButtonElement;
  remove: HTMLButtonElement;
  onRetry(item: T): void;
  onRemove(item: T): void;
};

// The sheet for one photo that isn't shared yet: why, and what the guest can do about it.
export function createUnsentSheet<T extends SheetItem>({ sheet, img, reason, retry, remove, onRetry, onRemove }: SheetParts<T>) {
  let current: T | null = null;
  let url = "";

  function refresh(item: T): void {
    if (current !== item) return;
    const isFailed = item.state === "failed";
    reason.classList.toggle("failed", isFailed);
    reason.textContent = isFailed ? "Didn’t upload. " + item.reason : "Not shared yet. It uploads by itself; it will try again if the connection drops.";
    retry.hidden = !isFailed || Boolean(item.final);
    remove.hidden = !isFailed;
  }

  function open(item: T): void {
    current = item;
    img.hidden = item.tile.classList.contains("no-preview");
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(item.prepared?.original ?? item.file);
    img.src = url;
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
