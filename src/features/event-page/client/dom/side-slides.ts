import { byId } from "../../../../client/dom/find";
import type { PhotoFetch } from "../_viewer-loading";

export function setUpSideSlides(displayUrl: (id: string) => string) {
  const images = { prev: byId("prev-img", HTMLImageElement), next: byId("next-img", HTMLImageElement) };

  function fetchImage(fetch: PhotoFetch): HTMLImageElement {
    const img = new Image();
    img.fetchPriority = fetch.priority;
    img.src = displayUrl(fetch.id);
    return img;
  }

  // A side with no photo hides both its slide and its arrow button.
  function showSlide(side: "prev" | "next", fetch: PhotoFetch | null): void {
    const img = images[side];
    byId(side).hidden = !fetch;
    byId(`slide-${side}`).hidden = !fetch;
    if (fetch) {
      img.fetchPriority = fetch.priority;
      img.src = displayUrl(fetch.id);
    } else img.removeAttribute("src");
  }

  // A photo swiped to has already loaded in its side slide, so the centre can show it at once.
  function isSharp(id: string): boolean {
    return [images.prev, images.next].some((img) => img.getAttribute("src") === displayUrl(id) && img.complete && img.naturalWidth > 0);
  }

  return { fetchImage, showSlide, isSharp };
}
