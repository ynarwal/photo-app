import { find } from "../../../../client/dom/find";

function clicked(event: Event, selector: string): HTMLElement | null {
  return event.target instanceof Element ? event.target.closest<HTMLElement>(selector) : null;
}

export function setUpReviewSheet(openSheet: (sheet: HTMLDialogElement) => void): void {
  const sheet = document.getElementById("review-sheet");
  if (!(sheet instanceof HTMLDialogElement)) return;
  const photo = find(sheet, "#review-photo", HTMLImageElement);
  document.addEventListener("click", (event) => {
    const thumb = clicked(event, ".view-pending");
    if (!thumb) return;
    const id = thumb.dataset.id ?? "";
    const isReported = thumb.dataset.list === "reports";
    const rowBase = `${sheet.dataset.hostBase}${isReported ? "reports" : "review"}/${id}/`;
    const verb = isReported ? "keep" : "approve";
    find(sheet, "#review-title").textContent = isReported ? "Reported photo" : "Photo to review";
    photo.src = `${sheet.dataset.photoBase}${id}/display`;
    photo.alt = `Photo by ${thumb.dataset.name}`;
    const approve = find(sheet, "#review-approve", HTMLFormElement);
    approve.action = `${rowBase}${verb}`;
    find(approve, "button").textContent = isReported ? "Keep" : "Approve";
    find(sheet, "#review-delete").dataset.action = `${rowBase}delete`;
    openSheet(sheet);
  });
}

export function setUpReviewDeleteSheet(openSheet: (sheet: HTMLDialogElement) => void): void {
  const sheet = document.getElementById("review-delete-sheet");
  if (!(sheet instanceof HTMLDialogElement)) return;
  document.addEventListener("click", (event) => {
    const action = clicked(event, ".delete-pending")?.dataset.action;
    if (!action) return;
    find(sheet, "#review-delete-form", HTMLFormElement).action = action;
    openSheet(sheet);
  });
}
