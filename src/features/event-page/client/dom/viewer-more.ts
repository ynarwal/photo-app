import { byId, find } from "../../../../client/dom/find";

export function setUpMore(): void {
  const sheet = document.getElementById("more-sheet");
  const opener = document.getElementById("more-btn");
  if (!(sheet instanceof HTMLDialogElement) || !opener) return;
  opener.addEventListener("click", () => {
    // Safari doesn't focus a tapped button, and closing a sheet returns focus to what had it.
    opener.focus();
    sheet.showModal();
  });
  find(sheet, "#more-close").addEventListener("click", () => sheet.close());
  for (const choice of sheet.querySelectorAll<HTMLElement>("[data-action]")) {
    const { action } = choice.dataset;
    if (!action) continue;
    choice.addEventListener("click", () => {
      sheet.close();
      byId(action).click();
    });
  }
}
