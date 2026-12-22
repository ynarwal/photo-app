import { find } from "../../../../client/dom/find";

// The photo's own thumbnail, in the shape the sharp photo will have.
export function showPlaceholder(placeholder: HTMLImageElement, button: HTMLElement): void {
  const thumb = find(button, "img", HTMLImageElement);
  // Until a new image arrives, the browser keeps painting the old one.
  if (!thumb.complete) placeholder.removeAttribute("src");
  placeholder.src = thumb.src;
  const width = Number(button.dataset.w);
  const height = Number(button.dataset.h);
  const isSized = width > 0 && height > 0;
  placeholder.classList.toggle("sized", isSized);
  if (!isSized) return;
  placeholder.style.setProperty("--ar", `${width} / ${height}`);
  placeholder.style.setProperty("--ar-num", String(width / height));
}
