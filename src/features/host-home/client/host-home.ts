import { byId, find } from "../../../client/dom/find";
import { fillEventName } from "../../../client/dom/event-name-draft";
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

for (const opener of document.querySelectorAll("a.fab, a.new-event, a.start")) {
  opener.addEventListener("click", (e) => {
    e.preventDefault();
    openNewSheet();
  });
}

for (const button of document.querySelectorAll<HTMLElement>("[data-sheet]")) {
  button.addEventListener("click", () => openSheet(byId(button.dataset.sheet ?? "", HTMLDialogElement)));
}

const newForm = newSheet.querySelector("form");
if (newForm && fillEventName(newForm) === "new") openNewSheet();

for (const button of document.querySelectorAll<HTMLElement>(".copy-row")) {
  button.addEventListener("click", async () => {
    const isCopied = await navigator.clipboard.writeText(button.dataset.link!).then(() => true, () => false);
    showToast(isCopied ? "Copied" : "Couldn’t copy the link.");
  });
}
