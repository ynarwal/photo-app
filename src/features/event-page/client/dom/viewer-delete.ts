import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";
import { byId, closest } from "../../../../client/dom/find";
import { onTapOutside } from "../../../../client/dom/tap-outside";
import { deletedNotice, deleteQuestion, kindOf, mayBeGone } from "../_media-words";
import { announceOnPage } from "./page-announce";

type DeleteHost = {
  host: Window["viewerHost"];
  photoUrl(id: string): string;
  current(): HTMLElement | undefined;
  onDeleted(tile: HTMLElement): void;
  onGone(tile: HTMLElement): void;
};

const SWIPE_DISTANCE = 50;

// The same photo or video can also sit in another list, such as the photos a guest is in.
export function removeTiles(tile: HTMLElement): void {
  const same = document.querySelectorAll<HTMLElement>(`button.open[data-id="${CSS.escape(tile.dataset.id ?? "")}"]`);
  for (const button of same) closest(button, "figure").remove();
  if (kindOf(tile) === "video") {
    const gridEnd = byId("grid-end");
    gridEnd.dataset.clips = String(Math.max(0, Number(gridEnd.dataset.clips) - 1));
  }
  window.viewerHost.photoDeleted();
}

function statusOf(url: string, init: RequestInit): Promise<number | null> {
  return fetch(url, init).then((response) => response.status, () => null);
}

export function setUpDelete({ host, photoUrl, current, onDeleted, onGone }: DeleteHost): { closeDeleteSheet(): void } {
  const sheet = byId("delete-sheet", HTMLDialogElement);
  const opener = byId("delete");
  let deleting: HTMLElement | undefined;
  opener.addEventListener("click", () => {
    deleting = current();
    if (!deleting) return;
    byId("delete-title").textContent = deleteQuestion(kindOf(deleting), host.isHost);
    sheet.showModal();
  });
  byId("delete-cancel").addEventListener("click", () => sheet.close());
  byId("delete-x").addEventListener("click", () => sheet.close());
  onTapOutside(sheet, () => sheet.close());
  sheet.addEventListener("close", () => opener.focus());
  sheet.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const stops = [...sheet.querySelectorAll("button")];
    const [edge, other] = e.shiftKey ? [stops[0], stops.at(-1)] : [stops.at(-1), stops[0]];
    if (document.activeElement !== edge) return;
    e.preventDefault();
    other?.focus();
  });
  let startY: number | null = null;
  sheet.addEventListener("pointerdown", (e) => {
    startY = e.clientY;
  });
  sheet.addEventListener("pointerup", (e) => {
    if (startY !== null && e.clientY - startY >= SWIPE_DISTANCE) sheet.close();
    startY = null;
  });
  const button = byId("delete-confirm", HTMLButtonElement);
  button.addEventListener("click", async () => {
    const tile = deleting;
    if (!tile) return;
    const url = photoUrl(tile.dataset.id ?? "");
    const answer = await whileBusy(button, async () => {
      const status = await statusOf(`${url}/delete`, { method: "POST" });
      if (status === null || !mayBeGone(status)) return status;
      return (await statusOf(`${url}/thumb`, { cache: "no-store" })) === 404 ? "gone" : status;
    });
    if (!tile.isConnected) return;
    if (answer === "gone") {
      onGone(tile);
      return;
    }
    const failure = `Couldn’t delete the ${kindOf(tile)}.`;
    if (answer !== 204) {
      refocusAfterBusy(button);
      host.showError(failure);
      return;
    }
    host.hideToast(failure);
    sheet.close();
    onDeleted(tile);
    announceOnPage(deletedNotice(kindOf(tile)));
  });
  return { closeDeleteSheet: () => sheet.close() };
}
