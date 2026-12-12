import { openSheet } from "./_sheets";
import "./_today";

const newSheet = document.getElementById("new-sheet") as HTMLDialogElement;
for (const opener of document.querySelectorAll("a.fab, a.new-event")) {
  opener.addEventListener("click", (e) => {
    e.preventDefault();
    openSheet(newSheet);
    newSheet.querySelector("input")!.focus();
  });
}
