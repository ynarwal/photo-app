import { goneNotice, kindOf } from "../_media-words";
import { removeTiles } from "./viewer-delete";

type GoneHost = {
  host: Window["viewerHost"];
  viewer: HTMLDialogElement;
  current(): HTMLElement | undefined;
  nearest(tile: HTMLElement): HTMLElement | null;
  dropComment(): void;
  show(tile: HTMLElement): void;
  closeWithNothingLeft(): void;
};

// Leaves a photo or video that someone else deleted. Sheets close first, so none of them acts on the one shown next.
export function setUpGone({ host, viewer, current, nearest, dropComment, show, closeWithNothingLeft }: GoneHost): (tile: HTMLElement) => void {
  return (tile) => {
    const isAlreadyLeft = !tile.isConnected || current() !== tile;
    if (isAlreadyLeft || !viewer.open) return;
    for (const sheet of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) if (sheet !== viewer) sheet.close();
    dropComment();
    const next = nearest(tile);
    removeTiles(tile);
    host.showToast(goneNotice(kindOf(tile)));
    // The viewer steps back off its own history entry, so a closed sheet's step back has to land first.
    const isSheetSteppingBack = history.state?.sheet === true;
    if (next) show(next);
    else if (isSheetSteppingBack) window.addEventListener("popstate", closeWithNothingLeft, { once: true });
    else closeWithNothingLeft();
  };
}
