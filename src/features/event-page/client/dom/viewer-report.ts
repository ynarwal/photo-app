import { byId, closest, find } from "../../../../client/dom/find";
import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";
import { kindOf } from "../_media-words";

type ReportHost = {
  host: Window["viewerHost"];
  photoUrl(id: string): string;
  current(): HTMLElement | undefined;
};

function showReport(tile: HTMLElement): void {
  const button = document.getElementById("report");
  if (!(button instanceof HTMLButtonElement)) return;
  const { mine, pending, reported } = closest(tile, "figure").dataset;
  const isReported = reported === "1";
  button.hidden = mine === "1" || pending === "1";
  button.disabled = isReported;
  const words = isReported ? "Reported" : "Report to host";
  find(button, ".label").textContent = words;
  button.setAttribute("aria-label", words);
}

// Nothing is sent until the guest confirms in the sheet.
export function setUpReport({ host, photoUrl, current }: ReportHost): { showReport(tile: HTMLElement): void } {
  const sheet = document.getElementById("report-sheet");
  const opener = document.getElementById("report");
  if (!(sheet instanceof HTMLDialogElement) || !opener) return { showReport };
  const title = find(sheet, "#report-title");
  const confirm = find(sheet, "#report-confirm", HTMLButtonElement);
  const error = find(sheet, "#report-error");
  let reporting: HTMLElement | undefined;

  opener.addEventListener("click", () => {
    reporting = current();
    if (!reporting) return;
    title.textContent = `Report this ${kindOf(reporting)}?`;
    error.hidden = true;
    // Safari doesn't focus a tapped button, and closing a sheet returns focus to what had it.
    opener.focus();
    sheet.showModal();
  });

  const report = async (tile: HTMLElement): Promise<void> => {
    if (!host.guest()) {
      host.askName("What’s your name?", () => void report(tile));
      return;
    }
    error.hidden = true;
    const res = await whileBusy(confirm, () => fetch(`${photoUrl(tile.dataset.id ?? "")}/report`, { method: "POST" }).catch(() => null));
    if (!res?.ok) {
      error.textContent = `Couldn’t report the ${kindOf(tile)}. Try again.`;
      error.hidden = false;
      refocusAfterBusy(confirm);
      return;
    }
    closest(tile, "figure").dataset.reported = "1";
    const shown = current();
    if (shown) showReport(shown);
    if (reporting === tile) sheet.close();
    // The Report button is off now, so it can't have focus back. A quick answer leaves focus on the closed sheet's button.
    const focused = document.activeElement;
    const isInClosedSheet = !sheet.open && sheet.contains(focused);
    const hasLostPlace = focused === document.body || focused === opener || isInClosedSheet;
    if (hasLostPlace) byId("close").focus();
    host.showToast("Reported. The host will take a look.");
  };
  confirm.addEventListener("click", () => {
    if (reporting) void report(reporting);
  });
  return { showReport };
}
