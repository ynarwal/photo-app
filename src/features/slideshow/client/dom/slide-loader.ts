import { loadClip, type SlideMedia } from "./clip-slide";
import { afterLoad, beforeLoad, isPortrait, maxAcrossScreen } from "../_slide-pairing";

type SlideQueue = {
  BASE: string;
  portraitOf: Map<string, boolean>;
  clipIds: Set<string>;
  nextId(): string | undefined;
  putBack(id: string): void;
};

export function setUpSlideLoader({ BASE, portraitOf, clipIds, nextId, putBack }: SlideQueue): () => Promise<SlideMedia[]> {
  async function loadPhoto(id: string): Promise<HTMLImageElement | null> {
    const img = document.createElement("img");
    img.alt = "";
    img.dataset.id = id;
    img.src = BASE + "/photos/" + id + "/display";
    try {
      await img.decode();
      return img;
    } catch {
      return null;
    }
  }

  // Portrait photos share a landscape screen; a landscape photo or a video always gets a slide to itself.
  async function loadSlide(): Promise<SlideMedia[]> {
    const maxAcross = maxAcrossScreen(innerWidth, innerHeight);
    const photos: SlideMedia[] = [];
    const used = new Set<string>();
    const failed = new Set<string>();
    while (photos.length < maxAcross) {
      const id = nextId();
      if (!id) break;
      const isFirst = photos.length === 0;
      const before = beforeLoad({
        isFirst,
        isFailed: failed.has(id),
        isUsed: used.has(id),
        isKnownLandscape: portraitOf.get(id) === false,
        isClip: clipIds.has(id),
      });
      if (before === "stop") break;
      if (before === "put-back") {
        putBack(id);
        break;
      }
      const isClip = clipIds.has(id);
      const clip = isClip ? await loadClip(`${BASE}/photos/${id}`, id) : null;
      if (clip) return [clip];
      const img = await loadPhoto(id);
      if (!img) {
        failed.add(id);
        continue;
      }
      const after = afterLoad(isFirst, isPortrait(img.naturalWidth, img.naturalHeight));
      if (after === "put-back") {
        putBack(id);
        break;
      }
      used.add(id);
      photos.push(img);
      if (isClip || after === "keep-and-stop") break;
    }
    return photos;
  }

  return loadSlide;
}
