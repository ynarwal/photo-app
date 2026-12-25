import { byId, closest, find } from "../../../../client/dom/find";
import { onTapOutside } from "../../../../client/dom/tap-outside";
import { readStored, writeStored } from "../../../../client/_stored";
import { kindOf } from "../_media-words";
import { postFailureMessage } from "../_comment-list";

type ReactionsHost = {
  host: Window["viewerHost"];
  photoUrl(id: string): string;
  current(): HTMLElement | undefined;
};

const HIGHLIGHT_NOTE_MS = 8000;

function figureOf(button: HTMLElement): HTMLElement {
  return closest(button, "figure");
}

function buttonOf(figure: HTMLElement): HTMLElement {
  return find(figure, "button.open");
}

export function setUpReactions({ host, photoUrl, current }: ReactionsHost) {
  function syncLike() {
    const dst = document.getElementById("like-full");
    if (!dst) return;
    const src = find(figureOf(current()!), "button.like");
    dst.setAttribute("aria-pressed", src.getAttribute("aria-pressed")!);
    dst.toggleAttribute("data-saving", src.hasAttribute("data-saving"));
    const count = find(src, ".n").textContent!;
    find(dst, ".n").textContent = count;
    byId("like-label").textContent = count === "1" ? "Like" : "Likes";
    const likedBy = byId("liked-by");
    likedBy.hidden = count === "0";
    likedBy.ariaLabel = likedBy.textContent = `Liked by ${count}`;
  }

  function syncStar() {
    const dst = document.getElementById("star-full");
    if (!dst) return;
    const starred = figureOf(current()!).dataset.starred === "1";
    dst.setAttribute("aria-pressed", String(starred));
  }

  const HIGHLIGHT_NOTE_KEY = `highlight-note-${host.token}`;
  function announceFirstHighlight() {
    if (readStored(() => localStorage, HIGHLIGHT_NOTE_KEY)) return;
    writeStored(() => localStorage, HIGHLIGHT_NOTE_KEY, "1");
    const note = byId("highlight-note");
    note.textContent = "Added to Highlights. Everyone at the event can see these.";
    note.classList.add("show");
    setTimeout(() => note.classList.remove("show"), HIGHLIGHT_NOTE_MS);
  }

  function isCurrent(figure: HTMLElement): boolean {
    const shown = current();
    return !!shown && figureOf(shown) === figure;
  }

  function showStar(figure: HTMLElement, starred: boolean) {
    if (starred) figure.dataset.starred = "1";
    else delete figure.dataset.starred;
    find(figure, "button.star").setAttribute("aria-pressed", String(starred));
    if (isCurrent(figure)) syncStar();
    if (host.activeAlbum() === "starred") figure.hidden = !starred;
    host.starChanged();
  }

  const starsInFlight = new Set<string>();
  async function toggleStar(figure: HTMLElement) {
    const id = buttonOf(figure).dataset.id!;
    if (starsInFlight.has(id)) return;
    const starred = figure.dataset.starred !== "1";
    starsInFlight.add(id);
    showStar(figure, starred);
    const res = await fetch(`${photoUrl(id)}/star`, { method: starred ? "POST" : "DELETE" }).catch(() => null);
    starsInFlight.delete(id);
    const kind = kindOf(buttonOf(figure));
    const failure = starred ? `Couldn’t add the ${kind} to Highlights.` : `Couldn’t remove the ${kind} from Highlights.`;
    if (!res?.ok) {
      showStar(figure, !starred);
      host.showError(failure);
      return;
    }
    host.hideToast(failure);
    if (starred) announceFirstHighlight();
  }

  const LIKE_FORMAT = new Intl.NumberFormat("en");
  const likesInFlight = new Set<string>();
  // The last like failure shown, either our words or the server's, so the next like that works can clear it.
  let likeError = "";
  async function toggleLike(figure: HTMLElement) {
    if (!host.guest()) {
      host.askName("What’s your name?", () => toggleLike(figure));
      return;
    }
    const button = find(figure, "button.like");
    const id = buttonOf(figure).dataset.id!;
    if (likesInFlight.has(id)) return;
    const countEl = find(button, ".n");
    const wasLiked = button.getAttribute("aria-pressed") === "true";
    const oldCount = countEl.textContent!;
    const showLike = (isLiked: boolean, count: string) => {
      button.setAttribute("aria-pressed", String(isLiked));
      countEl.textContent = count;
      host.setLikeLabel(figure);
      if (isCurrent(figure)) syncLike();
    };
    showLike(!wasLiked, LIKE_FORMAT.format(Math.max(0, Number(oldCount.replace(/,/g, "")) + (wasLiked ? -1 : 1))));
    const kind = kindOf(buttonOf(figure));
    const failure = wasLiked ? `Couldn’t remove your like from the ${kind}.` : `Couldn’t like the ${kind}.`;
    likesInFlight.add(id);
    button.setAttribute("data-saving", "");
    if (isCurrent(figure)) syncLike();
    let error = failure;
    try {
      const res = await fetch(`${photoUrl(id)}/like`, { method: wasLiked ? "DELETE" : "POST" });
      if (!res.ok) {
        error = postFailureMessage(res.status, await res.text().catch(() => ""), failure);
        throw new Error(`like answered ${res.status}`);
      }
      const data = (await res.json()) as { liked: boolean; count: number };
      showLike(data.liked, LIKE_FORMAT.format(data.count));
      host.hideToast(likeError);
    } catch {
      showLike(wasLiked, oldCount);
      likeError = error;
      host.showError(likeError);
    } finally {
      likesInFlight.delete(id);
      button.removeAttribute("data-saving");
      if (isCurrent(figure)) syncLike();
    }
  }

  document.addEventListener("like-photo", (e) => toggleLike((e as CustomEvent<HTMLElement>).detail));
  document.addEventListener("star-photo", (e) => toggleStar((e as CustomEvent<HTMLElement>).detail));
  document.getElementById("star-full")?.addEventListener("click", () => toggleStar(figureOf(current()!)));
  if (!document.getElementById("like-full")) return { syncLike, syncStar };

  const likersSheet = byId("likers-sheet", HTMLDialogElement);
  async function fetchLikers(id: string): Promise<string[] | null> {
    try {
      const res = await fetch(`${photoUrl(id)}/like`);
      if (!res.ok) return null;
      return ((await res.json()) as { names: string[] }).names;
    } catch {
      return null;
    }
  }
  async function showLikers() {
    const tile = current()!;
    const names = await fetchLikers(tile.dataset.id!);
    if (current() !== tile) return;
    const failure = `Couldn’t show who liked the ${kindOf(tile)}.`;
    if (!names) {
      host.showError(failure);
      return;
    }
    host.hideToast(failure);
    byId("likers").replaceChildren(
      ...names.map((name) => {
        const item = document.createElement("li");
        item.textContent = name;
        return item;
      }),
    );
    if (!likersSheet.open) likersSheet.showModal();
  }
  byId("likers-close").addEventListener("click", () => likersSheet.close());
  onTapOutside(likersSheet, () => likersSheet.close());
  byId("like-full").addEventListener("click", () => toggleLike(figureOf(current()!)));
  byId("liked-by").addEventListener("click", showLikers);

  return { syncLike, syncStar };
}
