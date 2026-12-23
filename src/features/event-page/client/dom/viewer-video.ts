import { byId } from "../../../../client/dom/find";
import { isStopped, isWaiting, keyMeans, startsByItself, tapMeans, type Phase } from "../_playback";
import { createPlayers, type Clip } from "./players";

type VideoHost = {
  slide: HTMLElement;
  photoUrl(id: string): string;
  reducedMotion: MediaQueryList;
  shape(tile: HTMLElement): number;
  onGone(id: string): void;
};

type Neighbours = { ahead: HTMLElement | null; behind: HTMLElement | null };

function clipOf(tile: HTMLElement | null): Clip | null {
  if (!tile || tile.dataset.clip === undefined) return null;
  return { id: tile.dataset.id ?? "", label: tile.querySelector("img")?.alt ?? "" };
}

function showPhase(phase: Phase): void {
  const play = byId("video-play");
  play.setAttribute("aria-label", isStopped(phase) ? "Play" : "Pause");
  play.hidden = phase === "failed";
  byId("video-stopped").hidden = !isStopped(phase);
  byId("video-spinner").hidden = !isWaiting(phase);
  byId("video-failed").hidden = phase !== "failed";
}

let shownShare = 0;
function showProgress(share: number): void {
  const bar = byId("video-progress");
  // Going back to the start is a jump, not a slide backwards.
  bar.classList.toggle("moving", share > shownShare);
  shownShare = share;
  bar.style.setProperty("--played", share.toFixed(4));
}

// Playing the video on the viewer's centre slide. The photo viewer does the rest, the same as for a photo.
export function setUpVideo({ slide, photoUrl, reducedMotion, shape, onGone }: VideoHost) {
  const controls = byId("video-controls");
  const playButton = byId("video-play");
  const soundButton = byId("video-sound");
  let hadSound = false;
  let hasPressedPlay = false;
  const isShown = () => !controls.hidden;

  const players = createPlayers({
    slide,
    clipUrl: (id) => `${photoUrl(id)}/clip`,
    startsByItself: () => startsByItself({ reducesMotion: reducedMotion.matches, hasPressedPlay }),
    onPhase: showPhase,
    onMuted: (isMuted) => soundButton.setAttribute("aria-pressed", String(!isMuted)),
    onProgress: showProgress,
    onGone,
  });

  function togglePlay(): void {
    if (!isStopped(players.phase())) {
      players.pause();
      return;
    }
    hasPressedPlay = true;
    players.play();
  }

  function toggleSound(): void {
    hadSound = true;
    players.turnSound(players.isMuted());
  }

  playButton.addEventListener("click", togglePlay);
  soundButton.addEventListener("click", toggleSound);
  document.addEventListener("keydown", (e) => {
    const isBehindSheet = document.querySelector("dialog.sheet[open], #delete-sheet[open]") !== null;
    const hasModifier = e.ctrlKey || e.metaKey || e.altKey;
    const isIgnored = !isShown() || isBehindSheet || hasModifier || e.defaultPrevented;
    const action = isIgnored ? null : keyMeans(e.key, document.activeElement?.tagName ?? "");
    if (!action) return;
    e.preventDefault();
    if (e.repeat) return;
    if (action === "toggle-sound") toggleSound();
    else togglePlay();
  });

  return {
    show(tile: HTMLElement, { ahead, behind }: Neighbours): void {
      const clip = clipOf(tile);
      controls.hidden = clip === null;
      if (!clip) {
        players.stop();
        return;
      }
      controls.style.setProperty("--ar-num", String(shape(tile)));
      players.show(clip, { ahead: clipOf(ahead), behind: clipOf(behind) });
    },
    lookAhead: (tile: HTMLElement | null) => {
      if (isShown()) players.lookAhead(clipOf(tile));
    },
    tap(): void {
      if (!isShown()) return;
      const meaning = tapMeans(players.phase(), { isMuted: players.isMuted(), hadSound });
      if (meaning === "turn-sound-on") toggleSound();
      else if (meaning !== "nothing") togglePlay();
    },
    focusPlay: () => playButton.focus({ preventScroll: true }),
    unlock: players.unlock,
    suspend: players.suspend,
    resume: players.resume,
    picture: players.picture,
    stop(): void {
      controls.hidden = true;
      players.stop();
    },
  };
}
