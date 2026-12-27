import { afterLoad, beforeLoad, isPortrait, maxAcrossScreen } from "../_slide-pairing";

type SlideQueue = {
  BASE: string;
  portraitOf: Map<string, boolean>;
  nextId(): string | undefined;
  putBack(id: string): void;
};

export function setUpSlideLoader({ BASE, portraitOf, nextId, putBack }: SlideQueue): () => Promise<HTMLImageElement[]> {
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

  // Portrait photos share a landscape screen; a landscape photo always gets a slide to itself.
  async function loadSlide(): Promise<HTMLImageElement[]> {
    const maxAcross = maxAcrossScreen(innerWidth, innerHeight);
    const photos: HTMLImageElement[] = [];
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
      });
      if (before === "stop") break;
      if (before === "put-back") {
        putBack(id);
        break;
      }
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
      if (after === "keep-and-stop") break;
    }
    return photos;
  }

  return loadSlide;
}
