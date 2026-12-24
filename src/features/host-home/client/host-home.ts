import { copyText } from "../../../client/dom/copy-text";
import { byId, find } from "../../../client/dom/find";
import { fillEventName } from "../../../client/dom/event-name-draft";
import { reloadWhenKept } from "../../../client/dom/kept-page";
import { openSheet } from "../../../client/dom/sheets";
import { showError, showToast } from "../../../client/dom/toast";

if (document.cookie.split("; ").includes("event_deleted=1")) {
  document.cookie = "event_deleted=; Path=/host; Max-Age=0";
  showToast("Event deleted.");
}

const newSheet = byId("new-sheet", HTMLDialogElement);
function openNewSheet(): void {
  openSheet(newSheet);
  find(newSheet, "input").focus();
}

for (const opener of document.querySelectorAll("a.fab, a.new-event, a.start")) {
  opener.addEventListener("click", (e) => {
    e.preventDefault();
    openNewSheet();
  });
}

const newForm = newSheet.querySelector("form");
if (newForm && fillEventName(newForm) === "new") openNewSheet();
reloadWhenKept();

for (const button of document.querySelectorAll<HTMLElement>(".copy-row")) {
  button.addEventListener("click", async () => {
    if (await copyText(button.dataset.link!)) showToast("Link copied");
    else showError("Couldn’t copy the link.");
  });
}
