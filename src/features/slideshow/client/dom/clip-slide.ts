export type SlideMedia = HTMLImageElement | HTMLVideoElement;

const LOAD_WAIT_MS = 10_000;

function release(video: HTMLVideoElement): void {
  video.pause();
  video.removeAttribute("src");
  video.load();
}

export function releaseClips(media: Iterable<Element>): void {
  for (const element of media) if (element instanceof HTMLVideoElement) release(element);
}

export function clipIn(photos: SlideMedia[]): HTMLVideoElement | null {
  const [first] = photos;
  return first instanceof HTMLVideoElement ? first : null;
}

// Null when this browser can't play the clip, or it takes too long to arrive.
export async function loadClip(photoUrl: string, id: string): Promise<HTMLVideoElement | null> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.dataset.id = id;
  video.poster = `${photoUrl}/display`;
  video.src = `${photoUrl}/clip`;
  const isReady = await new Promise<boolean>((resolve) => {
    // An iPad fetches no more than this of a video nobody has tapped. The poster covers the rest of the wait.
    video.addEventListener("loadedmetadata", () => resolve(video.videoWidth > 0), { once: true });
    video.addEventListener("error", () => resolve(false), { once: true });
    setTimeout(() => resolve(false), LOAD_WAIT_MS);
  });
  if (isReady) return video;
  release(video);
  return null;
}
