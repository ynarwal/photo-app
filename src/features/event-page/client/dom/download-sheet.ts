import { byId, find } from "../../../../client/dom/find";
import { zipHint } from "../_save-way";

// Photos come and go after the page has loaded, and only the server knows how big they all are.
async function showCurrentCount(sheet: HTMLDialogElement): Promise<void> {
  const html = await fetch(location.pathname + location.search, { cache: "no-store" }).then((res) => (res.ok ? res.text() : null)).catch(() => null);
  if (html === null) return;
  const now = new DOMParser().parseFromString(html, "text/html").querySelector<HTMLElement>("#download-sheet");
  if (!now) return;
  sheet.dataset.count = now.dataset.count;
  for (const id of ["#download-title", "#download-summary"]) {
    const words = find(now, id).textContent;
    if (find(sheet, id).textContent !== words) find(sheet, id).textContent = words;
  }
  find(sheet, "#download-wifi").hidden = find(now, "#download-wifi").hidden;
}

export function setUpDownloadSheet(): void {
  const sheet = document.getElementById("download-sheet");
  if (!(sheet instanceof HTMLDialogElement)) return;
  const hint = byId("download-zip");
  hint.textContent = zipHint({ userAgent: navigator.userAgent, canShareFiles: typeof navigator.canShare === "function" });
  hint.hidden = hint.textContent === "";
  byId("download-all").addEventListener("click", (e) => {
    // Photos that arrived after the page loaded aren't in the summary; download directly.
    if (sheet.dataset.count === "0") return;
    e.preventDefault();
    sheet.showModal();
    void showCurrentCount(sheet);
  });
  byId("download-close").addEventListener("click", () => sheet.close());
  byId("download-start").addEventListener("click", () => sheet.close());
}
