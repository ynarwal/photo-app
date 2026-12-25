import { find } from "../../../../client/dom/find";

function clicked(event: Event, selector: string): HTMLElement | null {
  return event.target instanceof Element ? event.target.closest<HTMLElement>(selector) : null;
}

export function setUpReviewSheet(openSheet: (sheet: HTMLDialogElement) => void): void {
  const sheet = document.getElementById("review-sheet");
  if (!(sheet instanceof HTMLDialogElement)) return;
  const photo = find(sheet, "#review-photo", HTMLImageElement);
  const clip = find(sheet, "#review-clip", HTMLVideoElement);
  document.addEventListener("click", (event) => {
    const thumb = clicked(event, ".view-pending");
    if (!thumb) return;
    const id = thumb.dataset.id ?? "";
    const isClip = thumb.dataset.clip !== undefined;
    const isReported = thumb.dataset.list === "reports";
    const kind = isClip ? "video" : "photo";
    const still = `${sheet.dataset.photoBase}${id}/display`;
    const rowBase = `${sheet.dataset.hostBase}${isReported ? "reports" : "review"}/${id}/`;
    const verb = isReported ? "keep" : "approve";
    find(sheet, "#review-title").textContent = isReported ? `Reported ${kind}` : isClip ? "Video to review" : "Photo to review";
    photo.hidden = isClip;
    clip.hidden = !isClip;
    if (isClip) {
      clip.poster = still;
      clip.src = `${sheet.dataset.photoBase}${id}/clip`;
      clip.setAttribute("aria-label", `Video by ${thumb.dataset.name}`);
    } else {
      photo.src = still;
      photo.alt = `Photo by ${thumb.dataset.name}`;
    }
    const approve = find(sheet, "#review-approve", HTMLFormElement);
    approve.action = `${rowBase}${verb}`;
    find(approve, "button").textContent = isReported ? "Keep" : "Approve";
    const deleteButton = find(sheet, "#review-delete");
    deleteButton.dataset.action = `${rowBase}delete`;
    deleteButton.toggleAttribute("data-clip", isClip);
    openSheet(sheet);
  });
  sheet.addEventListener("close", () => {
    if (!clip.hasAttribute("src")) return;
    clip.pause();
    clip.removeAttribute("src");
    clip.load();
  });
}

export function setUpReviewDeleteSheet(openSheet: (sheet: HTMLDialogElement) => void): void {
  const sheet = document.getElementById("review-delete-sheet");
  if (!(sheet instanceof HTMLDialogElement)) return;
  document.addEventListener("click", (event) => {
    const button = clicked(event, ".delete-pending");
    if (!button?.dataset.action) return;
    const kind = button.dataset.clip === undefined ? "photo" : "video";
    find(sheet, "#review-delete-title").textContent = `Delete this ${kind}?`;
    const form = find(sheet, "#review-delete-form", HTMLFormElement);
    form.action = button.dataset.action;
    find(form, "button").textContent = `Delete ${kind}`;
    openSheet(sheet);
  });
}
