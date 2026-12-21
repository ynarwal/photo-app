import { byId, find } from "../../../../client/dom/find";
import { whileBusy } from "../../../../client/dom/busy";
import { mapFewAtATime } from "../_few-at-a-time";
import { STILL_ARRIVING, fetchOriginal, isStillArriving } from "./fetch-original";
import { showToast } from "../../../../client/dom/toast";

type SelectModeHost = {
  grid: HTMLElement;
  TOKEN: string;
  IS_HOST: boolean;
  SELECTION_MAX: number;
  unloaded(): number;
  loadRest(): Promise<void>;
  photosDeleted(removed: HTMLElement[], count: number): void;
};

function targetOf(e: Event): Element {
  return e.target as Element;
}

export function setUpSelectMode({ grid, TOKEN, IS_HOST, SELECTION_MAX, unloaded, loadRest, photosDeleted }: SelectModeHost): () => void {
  const SHARE_MAX = 10;
  const SHARE_FETCHES_AT_ONCE = 3;
  const selectBar = byId("selectbar");
  const selectToggle = byId("select-toggle");
  const shareButton = byId("selected-share", HTMLButtonElement);
  const canShareFiles = !!(navigator.canShare && typeof navigator.share === "function" && navigator.canShare({ files: [new File([""], "a.jpg", { type: "image/jpeg" })] }));
  const deleteButton = byId("selected-delete", HTMLButtonElement);
  const bulkDeleteSheet = byId("bulk-delete-sheet", HTMLDialogElement);
  function selectedFigures(): HTMLElement[] {
    return [...grid.querySelectorAll<HTMLElement>("figure.selected")];
  }
  function selectedIds(): string[] {
    return [...grid.querySelectorAll<HTMLElement>("figure.selected button.open")].map((b) => b.dataset.id!);
  }
  function visibleFigures(): HTMLElement[] {
    return [...grid.querySelectorAll<HTMLElement>("figure")].filter((f) => f.offsetParent !== null && f.querySelector("button.open"));
  }
  function allVisibleSelected(): boolean {
    const figures = visibleFigures();
    return unloaded() === 0 && figures.length > 0 && figures.every((f) => f.classList.contains("selected"));
  }
  function syncSelection(): void {
    const n = selectedIds().length;
    byId("select-all").textContent = allVisibleSelected() ? "Deselect all" : "Select all";
    byId("selected-count").textContent = n + " selected";
    const downloadButton = byId("selected-download", HTMLButtonElement);
    const downloadLabel = n === 0 ? "Download" : "Download " + n;
    downloadButton.disabled = n === 0;
    downloadButton.textContent = downloadLabel;
    downloadButton.setAttribute("aria-label", downloadLabel);
    shareButton.hidden = !canShareFiles || n === 0 || n > SHARE_MAX;
    const areAllMine = selectedFigures().every((f) => f.dataset.mine === "1");
    deleteButton.hidden = n === 0 || !(IS_HOST || areAllMine);
  }
  function setSelecting(on: boolean): void {
    document.body.classList.toggle("selecting", on);
    selectBar.hidden = !on;
    for (const b of grid.querySelectorAll("button.open")) {
      if (on) b.setAttribute("aria-pressed", "false");
      else b.removeAttribute("aria-pressed");
    }
    if (!on) for (const f of grid.querySelectorAll("figure.selected")) f.classList.remove("selected");
    syncSelection();
  }
  function tooManySelected(): void {
    showToast("You can select up to " + SELECTION_MAX + " photos at a time.");
  }
  selectToggle.addEventListener("click", () => setSelecting(!document.body.classList.contains("selecting")));
  byId("select-cancel").addEventListener("click", () => setSelecting(false));
  document.addEventListener("keydown", (e) => {
    const isEscape = e.key === "Escape";
    const isSelecting = document.body.classList.contains("selecting");
    const isOverlayOpen = document.querySelector("dialog[open]") !== null;
    if (isEscape && isSelecting && !isOverlayOpen) setSelecting(false);
  });
  byId("select-all").addEventListener("click", async () => {
    await loadRest();
    const figures = visibleFigures();
    const chosen = allVisibleSelected() ? [] : figures.slice(0, SELECTION_MAX);
    if (chosen.length < figures.length && chosen.length > 0) tooManySelected();
    for (const f of figures) {
      const isSelected = chosen.includes(f);
      f.classList.toggle("selected", isSelected);
      find(f, "button.open").setAttribute("aria-pressed", String(isSelected));
    }
    syncSelection();
  });
  // The zip leaves out photos whose original hasn't arrived, so say so rather than hand over fewer photos than picked.
  byId("selected-download").addEventListener("click", async () => {
    const buttons = [...grid.querySelectorAll<HTMLElement>("figure.selected button.open")];
    const isArriving = await mapFewAtATime(buttons, SHARE_FETCHES_AT_ONCE, (b) => isStillArriving(`/e/${TOKEN}/photos/${b.dataset.id}/original`, b));
    const ready = buttons.filter((_, i) => !isArriving[i]).map((b) => b.dataset.id);
    if (ready.length < buttons.length) showToast(STILL_ARRIVING);
    if (!ready.length) return;
    const a = document.createElement("a");
    a.href = `/e/${TOKEN}/photos.zip?ids=${ready.join(",")}`;
    a.download = "";
    document.body.append(a);
    a.click();
    a.remove();
  });
  deleteButton.addEventListener("click", () => {
    const n = selectedIds().length;
    byId("bulk-delete-title").textContent = `Delete ${n} ${n === 1 ? "photo" : "photos"}? This can’t be undone.`;
    bulkDeleteSheet.showModal();
  });
  byId("bulk-delete-cancel").addEventListener("click", () => bulkDeleteSheet.close());
  byId("bulk-delete-x").addEventListener("click", () => bulkDeleteSheet.close());
  bulkDeleteSheet.addEventListener("click", (e) => {
    if (e.target === bulkDeleteSheet) bulkDeleteSheet.close();
  });
  byId("bulk-delete-confirm", HTMLButtonElement).addEventListener("click", async (e) => {
    const ids = selectedIds();
    const res = await whileBusy(e.currentTarget as HTMLButtonElement, () => fetch(`/e/${TOKEN}/photos/delete`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids }),
    }).catch(() => null));
    if (!res || !res.ok) {
      showToast("Couldn’t delete the photos. Try again.");
      return;
    }
    const { deleted } = (await res.json()) as { deleted: string[] };
    const removed: HTMLElement[] = [];
    for (const f of selectedFigures()) {
      if (!deleted.includes(find(f, "button.open").dataset.id!)) continue;
      f.remove();
      removed.push(f);
    }
    bulkDeleteSheet.close();
    setSelecting(false);
    photosDeleted(removed, deleted.length);
    if (deleted.length < ids.length) showToast("Some photos couldn’t be deleted.");
  });
  shareButton.addEventListener("click", async () => {
    if (shareButton.disabled) return;
    shareButton.disabled = true;
    shareButton.classList.add("busy");
    shareButton.setAttribute("aria-busy", "true");
    const ids = selectedIds();
    let readyFiles = 0;
    const showProgress = () => {
      shareButton.textContent = `Preparing ${readyFiles} of ${ids.length}`;
    };
    showProgress();
    try {
      const files = await mapFewAtATime(ids, SHARE_FETCHES_AT_ONCE, async (id) => {
        const response = await fetchOriginal(`/e/${TOKEN}/photos/${id}/original`);
        if (response.status === 409) throw new Error(STILL_ARRIVING);
        if (!response.ok) throw new Error("fetch failed");
        const blob = await response.blob();
        readyFiles++;
        showProgress();
        const saveName = grid.querySelector<HTMLElement>(`button.open[data-id="${id}"]`)?.dataset.saveName;
        return new File([blob], saveName ?? id.slice(0, 8) + "." + (blob.type.split("/")[1] || "jpg"), { type: blob.type });
      });
      await navigator.share({ files });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      const isArriving = error instanceof Error && error.message === STILL_ARRIVING;
      showToast(isArriving ? STILL_ARRIVING : "Couldn’t share the photos. Try again.");
    } finally {
      shareButton.textContent = "Share";
      shareButton.disabled = false;
      shareButton.classList.remove("busy");
      shareButton.removeAttribute("aria-busy");
    }
  });

  // Long-press starts select mode; taps open, like or star a tile.
  const LONG_PRESS_MS = 500;
  let pressTimer = 0;
  let isLongPressed = false;
  function cancelPress(): void {
    clearTimeout(pressTimer);
  }
  grid.addEventListener(
    "touchstart",
    (e) => {
      cancelPress();
      const figure = targetOf(e).closest("figure");
      const isTile = figure !== null && figure.querySelector("button.open") !== null;
      const isFirstFinger = e.touches.length === 1;
      if (!figure || !isTile || !isFirstFinger || document.body.classList.contains("selecting")) return;
      pressTimer = setTimeout(() => {
        isLongPressed = true;
        setSelecting(true);
        figure.classList.add("selected");
        find(figure, "button.open").setAttribute("aria-pressed", "true");
        syncSelection();
      }, LONG_PRESS_MS);
    },
    { passive: true },
  );
  grid.addEventListener("touchmove", cancelPress, { passive: true });
  grid.addEventListener("touchend", () => {
    cancelPress();
    setTimeout(() => {
      isLongPressed = false;
    }, 400);
  });
  grid.addEventListener("touchcancel", cancelPress);
  grid.addEventListener("contextmenu", (e) => {
    if (targetOf(e).closest("button.open")) e.preventDefault();
  });
  grid.addEventListener("click", (e) => {
    if (isLongPressed) {
      isLongPressed = false;
      e.preventDefault();
      return;
    }
    const target = targetOf(e);
    if (document.body.classList.contains("selecting")) {
      const figure = target.closest("figure");
      if (!figure) return;
      if (!figure.classList.contains("selected") && selectedIds().length >= SELECTION_MAX) {
        tooManySelected();
        return;
      }
      const isSelected = figure.classList.toggle("selected");
      find(figure, "button.open").setAttribute("aria-pressed", String(isSelected));
      syncSelection();
      return;
    }
    const star = target.closest("button.star");
    if (star) {
      document.dispatchEvent(new CustomEvent("star-photo", { detail: star.closest("figure") }));
      return;
    }
    const like = target.closest("button.like");
    if (like) {
      document.dispatchEvent(new CustomEvent("like-photo", { detail: like.closest("figure") }));
      return;
    }
    const button = target.closest("button.open");
    if (!button) return;
    document.dispatchEvent(new CustomEvent("open-photo", { detail: button }));
  });
  return syncSelection;
}
