import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";
import { byId, closest } from "../../../../client/dom/find";
import { onTapOutside } from "../../../../client/dom/tap-outside";
import { deleteQuestion, kindOf } from "../_media-words";

type DeleteHost = {
  host: Window["viewerHost"];
  photoUrl(id: string): string;
  current(): HTMLElement | undefined;
  onDeleted(tile: HTMLElement): void;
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

export function setUpDelete({ host, photoUrl, current, onDeleted }: DeleteHost): { closeDeleteSheet(): void } {
  const sheet = byId("delete-sheet", HTMLDialogElement);
  const opener = byId("delete");
  opener.addEventListener("click", () => {
    const tile = current();
    if (!tile) return;
    byId("delete-title").textContent = deleteQuestion(kindOf(tile), host.isHost);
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
    const tile = current();
    if (!tile) return;
    const res = await whileBusy(button, () => fetch(`${photoUrl(tile.dataset.id ?? "")}/delete`, { method: "POST" }).catch(() => null));
    if (!res?.ok) {
      refocusAfterBusy(button);
      host.showToast(`Couldn’t delete the ${kindOf(tile)}.`);
      return;
    }
    sheet.close();
    onDeleted(tile);
  });
  return { closeDeleteSheet: () => sheet.close() };
}
