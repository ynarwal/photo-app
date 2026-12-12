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

const TOAST_MS = 1500;
const toast = document.getElementById("toast")!;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

for (const button of document.querySelectorAll<HTMLElement>(".copy-row")) {
  button.addEventListener("click", async () => {
    const isCopied = await navigator.clipboard.writeText(button.dataset.link!).then(() => true, () => false);
    toast.textContent = isCopied ? "Copied" : "Couldn’t copy the link.";
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), TOAST_MS);
  });
}
