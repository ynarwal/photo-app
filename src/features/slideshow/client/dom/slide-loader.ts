const WIDE_ASPECT = 2.4;

type SlideQueue = {
  BASE: string;
  portraitOf: Map<string, boolean>;
  nextId(): string | undefined;
  putBack(id: string): void;
};

function isPortrait(img: HTMLImageElement) {
  return img.naturalHeight > img.naturalWidth;
}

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
    const isLandscapeScreen = innerWidth > innerHeight;
    const isVeryWide = innerWidth / innerHeight >= WIDE_ASPECT;
    const maxAcross = !isLandscapeScreen ? 1 : isVeryWide ? 3 : 2;
    const photos: HTMLImageElement[] = [];
    const used = new Set<string>();
    const failed = new Set<string>();
    while (photos.length < maxAcross) {
      const id = nextId();
      if (!id) break;
      if (failed.has(id)) break;
      if (used.has(id)) {
        putBack(id);
        break;
      }
      const isFirst = photos.length === 0;
      const isKnownLandscape = portraitOf.get(id) === false;
      if (!isFirst && isKnownLandscape) {
        putBack(id);
        break;
      }
      const img = await loadPhoto(id);
      if (!img) {
        failed.add(id);
        continue;
      }
      if (!isFirst && !isPortrait(img)) {
        putBack(id);
        break;
      }
      used.add(id);
      photos.push(img);
      if (!isPortrait(img)) break;
    }
    return photos;
  }

  return loadSlide;
}
