import { closest, find } from "../../../../client/dom/find";
import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";
import { onTapOutside } from "../../../../client/dom/tap-outside";

type AlbumPickHost = {
  host: Window["viewerHost"];
  photoUrl(id: string): string;
  current(): HTMLElement | undefined;
};

function figureOf(button: HTMLElement): HTMLElement {
  return closest(button, "figure");
}

export function setUpAlbumPick({ host, photoUrl, current }: AlbumPickHost): void {
  const albumSheet = document.getElementById("album-pick-sheet") as HTMLDialogElement | null;
  if (!albumSheet) return;
  const list = find(albumSheet, "#album-pick-list");
  const albumTabs = () => [...document.querySelectorAll<HTMLElement>("#tabs .tab[data-album]")].filter((t) => /^[0-9]+$/.test(t.dataset.album!));
  let picking: HTMLElement | undefined;
  const fillAlbumList = (figure: HTMLElement) => {
    const tabs = albumTabs();
    find(albumSheet, "#album-pick-empty").hidden = tabs.length > 0;
    list.replaceChildren(
      ...tabs.map((tab) => {
        const button = document.createElement("button");
        const isIn = figure.dataset.album === tab.dataset.album;
        button.type = "button";
        button.className = "secondary album-choice";
        button.dataset.album = tab.dataset.album;
        button.setAttribute("aria-pressed", String(isIn));
        button.textContent = (isIn ? "✓ " : "") + (tab.textContent ?? "").trim();
        const item = document.createElement("li");
        item.append(button);
        return item;
      }),
    );
  };
  document.getElementById("add-to-album")?.addEventListener("click", () => {
    picking = current();
    if (!picking) return;
    fillAlbumList(figureOf(picking));
    albumSheet.showModal();
  });
  find(albumSheet, "#album-pick-close").addEventListener("click", () => albumSheet.close());
  onTapOutside(albumSheet, () => albumSheet.close());
  list.addEventListener("click", async (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>("button.album-choice");
    if (!button || !picking) return;
    const { id } = picking.dataset;
    const figure = figureOf(picking);
    const isIn = figure.dataset.album === button.dataset.album;
    const album = isIn ? null : Number(button.dataset.album);
    const res = await whileBusy(button, () =>
      fetch(`${photoUrl(id ?? "")}/album`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ album }) }).catch(() => null),
    );
    if (!res?.ok) {
      refocusAfterBusy(button);
      host.showToast("Couldn’t change the album.");
      return;
    }
    figure.dataset.album = album === null ? "" : String(album);
    albumSheet.close();
    host.showToast(album === null ? "Removed from album" : "Added to album");
  });
}
