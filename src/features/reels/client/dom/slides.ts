import { byId } from "../../../../client/dom/find";
import { mountedPlaces, reelAt, type Reel, type ReelList } from "../_reel-list";
import { clipFit } from "../_playback";

const ON_SCREEN_SHARE = 0.6;
const SETTLE_MS = 120;

type SlidesHost = {
  list: HTMLElement;
  stillUrl(id: string, size: "thumb" | "display"): string;
  onReach(id: string): void;
  onSettle(): void;
  onResize(): void;
};

// The slides around the clip on screen, in a list as tall as all the clips together.
export function createSlides(host: SlidesHost) {
  const { list } = host;
  const room = byId("reels-room");
  const slides = new Map<string, HTMLElement>();
  let isMoving = false;
  let screen = { width: 0, height: 0 };

  const watcher = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        const id = target instanceof HTMLElement ? target.dataset.id : undefined;
        if (isIntersecting && id !== undefined) host.onReach(id);
      }
    },
    { root: list, threshold: ON_SCREEN_SHARE },
  );

  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  function settle(): void {
    clearTimeout(settleTimer);
    if (!isMoving) return;
    isMoving = false;
    host.onSettle();
  }
  // Safari before version 26 has no scrollend event.
  list.addEventListener("scroll", () => {
    isMoving = true;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, SETTLE_MS);
  }, { passive: true });
  list.addEventListener("scrollend", settle);
  // Read here only, so a swipe never makes the browser lay the page out again.
  new ResizeObserver(() => {
    screen = list.getBoundingClientRect();
    host.onResize();
  }).observe(list);

  function createSlide(reel: Reel): HTMLElement {
    const slide = document.createElement("div");
    slide.className = "reel-slide";
    slide.dataset.id = reel.id;
    const still = document.createElement("img");
    still.className = "reel-still";
    still.alt = "";
    still.draggable = false;
    still.decoding = "async";
    still.src = host.stillUrl(reel.id, "thumb");
    slide.append(still);
    return slide;
  }

  return {
    isMoving: () => isMoving,
    screen: () => screen,
    render(reels: ReelList, place: number): void {
      room.style.setProperty("--total", String(reels.total));
      const wanted = new Set<string>();
      for (const mounted of mountedPlaces(reels, place)) {
        const reel = reelAt(reels, mounted);
        if (!reel) continue;
        wanted.add(reel.id);
        const slide = slides.get(reel.id) ?? createSlide(reel);
        slide.style.setProperty("--place", String(mounted));
        slide.dataset.fit = clipFit(reel, screen);
        if (slides.has(reel.id)) continue;
        slides.set(reel.id, slide);
        room.after(slide);
        watcher.observe(slide);
      }
      for (const [id, slide] of slides) {
        if (wanted.has(id)) continue;
        watcher.unobserve(slide);
        slide.remove();
        slides.delete(id);
      }
    },
    jumpTo(place: number): void {
      list.scrollTo({ top: place * screen.height, behavior: "instant" });
    },
    glideTo(place: number, isInstant: boolean): void {
      list.scrollTo({ top: place * screen.height, behavior: isInstant ? "instant" : "smooth" });
    },
    // The thumbnail shows at once. The larger still is worth its download only when the video is slow to start.
    sharpen(id: string): void {
      const still = slides.get(id)?.querySelector("img");
      const url = host.stillUrl(id, "display");
      if (!still || still.src.endsWith(url)) return;
      const larger = new Image();
      larger.src = url;
      // Shown before the next paint, so a clip swiped to doesn't turn blurred for a moment.
      if (larger.complete) {
        still.decoding = "sync";
        still.src = url;
        return;
      }
      larger.decode().then(() => {
        still.src = url;
      }, () => {});
    },
    clear(): void {
      clearTimeout(settleTimer);
      isMoving = false;
      watcher.disconnect();
      for (const slide of slides.values()) slide.remove();
      slides.clear();
    },
  };
}
