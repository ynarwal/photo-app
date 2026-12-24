import { byId, find } from "../../../client/dom/find";
import { closeSheet, openSheet } from "../../../client/dom/sheets";
import { showToast } from "../../../client/dom/toast";
import { setUpLook } from "./dom/look";

function showDone(): void {
  const saved = byId("admin-script", HTMLScriptElement).dataset.done;
  if (saved === undefined) return;
  history.replaceState(null, "", location.pathname);
  showToast(saved);
}

const confirmSheet = byId("confirm-sheet", HTMLDialogElement);
let toConfirm: HTMLFormElement | null = null;

function askFirst(form: HTMLFormElement): void {
  toConfirm = form;
  byId("confirm-title").textContent = form.dataset.title ?? "";
  byId("confirm-warning").textContent = form.dataset.confirm ?? "";
  openSheet(confirmSheet);
}

for (const form of document.querySelectorAll<HTMLFormElement>("form[data-confirm]")) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    askFirst(form);
  });
}

find(confirmSheet, "#confirm-remove").addEventListener("click", () => {
  closeSheet(confirmSheet);
  toConfirm?.submit();
});

showDone();
setUpLook(byId("look", HTMLFormElement));
