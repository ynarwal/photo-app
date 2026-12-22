import { clipWaitMs } from "../_clip-time";

// Decides when the next slide comes: after a set time for photos, or when a clip ends.
export function createSlideTimer(advance: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let playing: HTMLVideoElement | null = null;
  let isPaused = false;

  function waitForNext(photoMs: number): void {
    clearTimeout(timer);
    if (isPaused) return;
    timer = setTimeout(advance, playing ? clipWaitMs(playing.duration, playing.currentTime) : photoMs);
  }

  // A browser that refuses to play leaves the clip's still on the screen, timed like a photo.
  function play(clip: HTMLVideoElement, photoMs: number): void {
    clip.play().catch(() => {
      if (playing !== clip || isPaused) return;
      playing = null;
      waitForNext(photoMs);
    });
  }

  return {
    waitForNext,
    stop: () => clearTimeout(timer),
    show(clip: HTMLVideoElement | null, photoMs: number): void {
      playing?.pause();
      playing = clip;
      if (!clip) return;
      clip.addEventListener("ended", () => {
        if (playing === clip) advance();
      });
      if (!isPaused) play(clip, photoMs);
    },
    pause(): void {
      isPaused = true;
      clearTimeout(timer);
      playing?.pause();
    },
    resume(photoMs: number): void {
      isPaused = false;
      if (playing) play(playing, photoMs);
    },
  };
}
