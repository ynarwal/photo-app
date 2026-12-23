import { byId, find } from "../../../../client/dom/find";

export function setUpMore(current: () => HTMLElement | undefined): void {
  const sheet = document.getElementById("more-sheet");
  const opener = document.getElementById("more-btn");
  if (!(sheet instanceof HTMLDialogElement) || !opener) return;
  let openedFor: HTMLElement | undefined;
  opener.addEventListener("click", () => {
    openedFor = current();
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
      if (current() === openedFor) byId(action).click();
    });
  }
}
