type ReactionsHost = {
  host: Window["viewerHost"];
  photoUrl(id: string): string;
  current(): HTMLElement | undefined;
};

const HIGHLIGHT_NOTE_MS = 4000;

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function figureOf(button: HTMLElement): HTMLElement {
  return button.closest("figure")!;
}

function buttonOf(figure: HTMLElement): HTMLElement {
  return figure.querySelector<HTMLElement>("button.open")!;
}

export function setUpReactions({ host, photoUrl, current }: ReactionsHost) {
  function syncLike() {
    const src = figureOf(current()!).querySelector<HTMLElement>("button.like")!;
    const dst = byId("like-full");
    dst.setAttribute("aria-pressed", src.getAttribute("aria-pressed")!);
    const count = src.querySelector(".n")!.textContent!;
    dst.querySelector(".n")!.textContent = count;
    byId("like-label").textContent = count === "1" ? "Like" : "Likes";
  }

  function syncStar() {
    const dst = document.getElementById("star-full");
    if (!dst) return;
    const starred = figureOf(current()!).dataset.starred === "1";
    dst.setAttribute("aria-pressed", String(starred));
  }

  const HIGHLIGHT_NOTE_KEY = `highlight-note-${host.token}`;
  function announceFirstHighlight() {
    if (localStorage.getItem(HIGHLIGHT_NOTE_KEY)) return;
    localStorage.setItem(HIGHLIGHT_NOTE_KEY, "1");
    const note = byId("highlight-note");
    note.textContent = "Added to Highlights. Everyone at the event can see these.";
    note.classList.add("show");
    setTimeout(() => note.classList.remove("show"), HIGHLIGHT_NOTE_MS);
  }

  function isCurrent(figure: HTMLElement): boolean {
    const shown = current();
    return !!shown && figureOf(shown) === figure;
  }

  async function toggleStar(figure: HTMLElement) {
    const button = figure.querySelector<HTMLElement>("button.star")!;
    const id = buttonOf(figure).dataset.id!;
    const starred = figure.dataset.starred !== "1";
    const res = await fetch(`${photoUrl(id)}/star`, { method: starred ? "POST" : "DELETE" }).catch(() => null);
    if (!res?.ok) {
      host.showToast(starred ? "Couldn’t add the photo to Highlights." : "Couldn’t remove the photo from Highlights.");
      return;
    }
    if (starred) figure.dataset.starred = "1";
    else delete figure.dataset.starred;
    button.setAttribute("aria-pressed", String(starred));
    if (starred) announceFirstHighlight();
    if (isCurrent(figure)) syncStar();
    if (host.activeAlbum() === "starred") figure.hidden = !starred;
    host.starChanged();
  }

  const LIKE_FORMAT = new Intl.NumberFormat("en");
  const likesInFlight = new Set<string>();
  async function toggleLike(figure: HTMLElement) {
    if (!host.guest()) {
      host.askName("What’s your name?", () => toggleLike(figure));
      return;
    }
    const button = figure.querySelector<HTMLElement>("button.like")!;
    const id = buttonOf(figure).dataset.id!;
    if (likesInFlight.has(id)) return;
    const countEl = button.querySelector(".n")!;
    const wasLiked = button.getAttribute("aria-pressed") === "true";
    const oldCount = countEl.textContent!;
    const showLike = (isLiked: boolean, count: string) => {
      button.setAttribute("aria-pressed", String(isLiked));
      countEl.textContent = count;
      host.setLikeLabel(figure);
      if (isCurrent(figure)) syncLike();
    };
    showLike(!wasLiked, LIKE_FORMAT.format(Math.max(0, Number(oldCount.replace(/,/g, "")) + (wasLiked ? -1 : 1))));
    likesInFlight.add(id);
    try {
      const res = await fetch(`${photoUrl(id)}/like`, { method: wasLiked ? "DELETE" : "POST" });
      if (!res.ok) {
        showLike(wasLiked, oldCount);
        return;
      }
      const data = (await res.json()) as { liked: boolean; count: number };
      showLike(data.liked, LIKE_FORMAT.format(data.count));
    } catch {
      showLike(wasLiked, oldCount);
    } finally {
      likesInFlight.delete(id);
    }
  }

  document.addEventListener("like-photo", (e) => toggleLike((e as CustomEvent<HTMLElement>).detail));
  document.addEventListener("star-photo", (e) => toggleStar((e as CustomEvent<HTMLElement>).detail));
  document.getElementById("star-full")?.addEventListener("click", () => toggleStar(figureOf(current()!)));
  const likersSheet = byId<HTMLDialogElement>("likers-sheet");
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
    const count = byId("like-full").querySelector(".n")!.textContent;
    if (count === "0") return;
    const names = await fetchLikers(current()!.dataset.id!);
    if (!names) {
      host.showToast("Couldn’t show who liked the photo.");
      return;
    }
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
  likersSheet.addEventListener("click", (e) => {
    if (e.target === likersSheet) likersSheet.close();
  });
  byId("like-full").addEventListener("click", (e) => {
    const tappedCount = (e.target as HTMLElement).closest(".n") !== null;
    if (tappedCount) showLikers();
    else toggleLike(figureOf(current()!));
  });

  return { syncLike, syncStar };
}
