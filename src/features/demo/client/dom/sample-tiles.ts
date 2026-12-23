import { find } from "../../../../client/dom/find";
import { fromServer } from "../../../../client/dom/server-html";
import { photoAlt } from "../../../../core/comment-format";
import { orderTiles, viewOf, type OwnPhoto, type SampleEvent } from "../_sample-event";

const COUNT_FORMAT = new Intl.NumberFormat("en");

function likesOn(figure: HTMLElement): number {
  return Number(find(figure, "button.like .n").textContent?.replace(/,/g, ""));
}

// Puts the visitor's photos, likes and comments on the tiles the server sent. `tileHtml` is the server's own tile, to copy.
export function createSampleTiles(event: SampleEvent, tileHtml: string) {
  const blank = find(fromServer(tileHtml), "figure");
  // A document that is never shown, so making a tile doesn't load its picture.
  const workshop = blank.ownerDocument;

  function asHtml(...nodes: Node[]): string {
    const box = workshop.createElement("div");
    box.append(...nodes);
    return box.innerHTML;
  }

  function showReactions(figure: HTMLElement): void {
    const { id = "", name = "" } = find(figure, "button.open").dataset;
    const like = find(figure, "button.like");
    const count = event.likes(id);
    like.setAttribute("aria-pressed", String(event.isLiked(id)));
    like.setAttribute("aria-label", `Like photo by ${name}, ${COUNT_FORMAT.format(count)} ${count === 1 ? "like" : "likes"}`);
    find(like, ".n").textContent = COUNT_FORMAT.format(count);
    figure.dataset.comments = String(event.commentCount(id));
  }

  function showOwner(figure: HTMLElement, photo: OwnPhoto): void {
    find(figure, "button.open").dataset.name = event.guest();
    find(figure, "img", HTMLImageElement).alt = photoAlt(event.guest(), photo.addedAt);
    showReactions(figure);
  }

  function ownTile(photo: OwnPhoto): HTMLElement {
    const figure = workshop.importNode(blank, true);
    figure.dataset.album = photo.album;
    figure.dataset.mine = "1";
    const button = find(figure, "button.open");
    Object.assign(button.dataset, {
      id: photo.id,
      at: String(photo.addedAt),
      w: String(photo.width),
      h: String(photo.height),
      saveName: photo.saveName,
      display: photo.addresses.display,
      original: photo.addresses.original,
    });
    find(figure, "img", HTMLImageElement).setAttribute("src", photo.addresses.thumb);
    showOwner(figure, photo);
    return figure;
  }

  function learnFrom(figures: Iterable<HTMLElement>): void {
    for (const figure of figures) {
      event.learn(find(figure, "button.open").dataset.id ?? "", { likes: likesOn(figure), comments: Number(figure.dataset.comments) });
    }
  }

  return {
    learnFrom,
    tiles: (photos: OwnPhoto[]): string => `<div id="grid">${asHtml(...photos.map(ownTile))}</div>`,
    grid(served: string, params: URLSearchParams): string {
      const page = fromServer(served);
      const grid = find(page, "#grid");
      const sample = [...grid.querySelectorAll<HTMLElement>("figure")];
      learnFrom(sample);
      sample.forEach(showReactions);
      const view = viewOf(params);
      const own = event.inView(view).map(ownTile);
      const entry = (figure: HTMLElement) => ({ figure, likes: likesOn(figure) });
      grid.replaceChildren(...orderTiles(view.sort, own.map(entry), sample.map(entry)).map(({ figure }) => figure));
      const end = find(page, "#grid-end");
      end.dataset.total = String(Number(end.dataset.total) + own.length);
      return asHtml(page);
    },
    // After the visitor changes their name.
    showNewName(grid: HTMLElement): void {
      for (const button of grid.querySelectorAll<HTMLElement>("figure button.open")) {
        const photo = event.photo(button.dataset.id ?? "");
        const figure = button.closest("figure");
        if (photo && figure) showOwner(figure, photo);
      }
    },
  };
}
