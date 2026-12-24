import { copyText } from "../../../../client/dom/copy-text";
import { linkedPhotoId, LOOKUP_PAGE_SIZE, photoLink } from "../_photo-link";

type PhotoLinkHost = {
  host: Window["viewerHost"];
  grid: HTMLElement;
  viewer: HTMLDialogElement;
  current(): HTMLElement | undefined;
  openViewer(tile: HTMLElement): void;
};

const OPENING = "Opening the photo…";
const OPENING_TOAST_MS = 60_000;

export function setUpPhotoLink({ host, grid, viewer, current, openViewer }: PhotoLinkHost): void {
  document.getElementById("copy-link")?.addEventListener("click", async () => {
    const id = current()?.dataset.id;
    if (id === undefined) return;
    const link = photoLink(`${location.origin}/e/${host.token}`, id);
    const isCopied = await copyText(link);
    if (isCopied) host.showToast("Link copied");
    else host.showError("Couldn’t copy the link.");
  });

  const tileOf = (id: string) => [...grid.querySelectorAll<HTMLElement>("button.open")].find((b) => b.dataset.id === id);

  async function loadUntilFound(id: string): Promise<HTMLElement | undefined> {
    let tile = tileOf(id);
    while (!tile && host.unloaded() > 0) {
      const before = host.unloaded();
      await host.loadMore(LOOKUP_PAGE_SIZE);
      if (host.unloaded() === before) return undefined;
      tile = tileOf(id);
    }
    return tile;
  }

  // A photo this guest can't see never reaches the grid, so an unknown id just leaves the grid showing.
  async function openLinkedPhoto() {
    const id = linkedPhotoId(location.hash);
    if (id === null) return;
    history.replaceState(history.state, "", location.pathname + location.search);
    const isLookupNeeded = !tileOf(id) && host.unloaded() > 0;
    if (isLookupNeeded) host.showToast(OPENING, OPENING_TOAST_MS);
    const tile = await loadUntilFound(id).finally(() => {
      if (isLookupNeeded) host.hideToast(OPENING);
    });
    if (tile && !viewer.open) openViewer(tile);
  }
  openLinkedPhoto();
}
