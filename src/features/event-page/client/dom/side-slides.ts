import { byId, find } from "../../../../client/dom/find";
import type { PhotoFetch } from "../_viewer-loading";
import { showPlaceholder } from "./placeholder";

export type SidePhoto = { fetch: PhotoFetch; button: HTMLElement };

export function setUpSideSlides(displayUrl: (id: string) => string) {
  const images = { prev: byId("prev-img", HTMLImageElement), next: byId("next-img", HTMLImageElement) };

  function fetchImage(fetch: PhotoFetch): HTMLImageElement {
    const img = new Image();
    img.fetchPriority = fetch.priority;
    img.src = displayUrl(fetch.id);
    return img;
  }

  // A side with no photo hides both its slide and its arrow button.
  function showSlide(side: "prev" | "next", photo: SidePhoto | null): void {
    const img = images[side];
    const slide = byId(`slide-${side}`);
    byId(side).hidden = !photo;
    byId(side).setAttribute("aria-label", `${side === "prev" ? "Previous" : "Next"} ${photo?.button.dataset.clip ? "video" : "photo"}`);
    slide.hidden = !photo;
    const url = photo && displayUrl(photo.fetch.id);
    if (img.getAttribute("src") === url) return;
    // Without this, a slow photo's slide shows the photo that was there before it.
    img.removeAttribute("src");
    if (!photo || !url) return;
    showPlaceholder(find(slide, ".side-placeholder", HTMLImageElement), photo.button);
    slide.classList.add("loading");
    img.fetchPriority = photo.fetch.priority;
    img.src = url;
    const showSharp = () => {
      if (img.getAttribute("src") === url && img.naturalWidth > 0) slide.classList.remove("loading");
    };
    // An image can load and still refuse to decode ahead of time.
    img.decode().then(showSharp, showSharp);
  }

  // A photo swiped to has already loaded beside the photo or video before it, so the centre can show it at once.
  function isSharp(id: string): boolean {
    const shown = document.querySelectorAll<HTMLImageElement>(`img[src="${displayUrl(id)}"]`);
    return [...shown].some((img) => img.complete && img.naturalWidth > 0);
  }

  return { fetchImage, showSlide, isSharp };
}
