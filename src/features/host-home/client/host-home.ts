import { byId, find } from "../../../client/dom/find";
import { fillEventName } from "../../../client/dom/event-name-draft";
import { reloadWhenKept } from "../../../client/dom/kept-page";
import { limitEndDates } from "../../../client/dom/end-date-range";
import { openSheet } from "../../../client/dom/sheets";
import { showToast } from "../../../client/dom/toast";

if (document.cookie.split("; ").includes("event_deleted=1")) {
  document.cookie = "event_deleted=; Path=/host; Max-Age=0";
  showToast("Event deleted.");
}

const newSheet = byId("new-sheet", HTMLDialogElement);
function openNewSheet(): void {
  openSheet(newSheet);
  find(newSheet, "input").focus();
}

for (const opener of document.querySelectorAll("a.new-event, a.start")) {
  opener.addEventListener("click", (e) => {
    e.preventDefault();
    openNewSheet();
  });
}

const newForm = newSheet.querySelector("form");
if (newForm && fillEventName(newForm) === "new") openNewSheet();
reloadWhenKept();
limitEndDates();
