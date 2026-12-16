import { openSheet } from "../../../client/dom/sheets";
import "./dom/today";
import { showToast } from "../../../client/dom/toast";

const newSheet = document.getElementById("new-sheet") as HTMLDialogElement;
for (const opener of document.querySelectorAll("a.fab, a.new-event")) {
  opener.addEventListener("click", (e) => {
    e.preventDefault();
    openSheet(newSheet);
    newSheet.querySelector("input")!.focus();
  });
}

for (const button of document.querySelectorAll<HTMLElement>(".copy-row")) {
  button.addEventListener("click", async () => {
    const isCopied = await navigator.clipboard.writeText(button.dataset.link!).then(() => true, () => false);
    showToast(isCopied ? "Copied" : "Couldn’t copy the link.");
  });
}
