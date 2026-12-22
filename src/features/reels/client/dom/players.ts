import { pickPlayer, playersToEmpty, mayPreload } from "../_player-pool";
import { afterRefusedPlay, clipFit, isStopped, whyBroken, type Phase } from "../_playback";
import { reelAnnouncement } from "../_reel-words";
import type { Reel } from "../_reel-list";

const PLAYER_COUNT = 3;

type Player = { video: HTMLVideoElement; reel: Reel | null; canPlayThrough: boolean };
type PlayersHost = {
  list: HTMLElement;
  screen(): { width: number; height: number };
  clipUrl(id: string): string;
  // A phone set to reduce motion plays a clip only when the guest asks.
  startsByItself(): boolean;
  onPhase(phase: Phase): void;
  onMuted(isMuted: boolean): void;
  onProgress(share: number): void;
  onGone(id: string): void;
};

declare global {
  interface Navigator {
    connection?: { saveData?: boolean; effectiveType?: string };
  }
}

function createVideo(): HTMLVideoElement {
  const video = document.createElement("video");
  video.className = "reel-video";
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.loop = true;
  video.preload = "none";
  video.disablePictureInPicture = true;
  video.disableRemotePlayback = true;
  video.tabIndex = -1;
  return video;
}

// Some browsers play only the sound of a format they can't decode, and report no error.
function hasNoPicture(video: HTMLVideoElement): boolean {
  return video.readyState >= HTMLMediaElement.HAVE_METADATA && video.videoWidth === 0;
}

// Three video elements, moved between the slides, so a phone never holds more than three decoders and three downloads.
export function createPlayers(host: PlayersHost) {
  const players: Player[] = Array.from({ length: PLAYER_COUNT }, () => ({ video: createVideo(), reel: null, canPlayThrough: false }));
  host.list.append(...players.map((player) => player.video));
  let current: Player | null = null;
  let ahead: Reel | null = null;
  let phase: Phase = "loading";
  let isMuted = true;
  let resumesWhenVisible = false;

  const heldIds = () => players.map((player) => player.reel?.id ?? null);

  function setPhase(next: Phase): void {
    phase = next;
    host.onPhase(next);
  }

  function empty(player: Player): void {
    player.reel = null;
    player.canPlayThrough = false;
    player.video.pause();
    player.video.classList.remove("has-frame");
    if (!player.video.hasAttribute("src")) return;
    // Without load() the browser keeps the download and the decoder.
    player.video.removeAttribute("src");
    player.video.load();
  }

  function fill(player: Player, reel: Reel): void {
    empty(player);
    const { video } = player;
    player.reel = reel;
    video.setAttribute("aria-label", reelAnnouncement(reel));
    video.dataset.id = reel.id;
    video.preload = "auto";
    video.src = host.clipUrl(reel.id);
    if (!("requestVideoFrameCallback" in video)) return;
    video.requestVideoFrameCallback(() => {
      if (player.reel?.id === reel.id) video.classList.add("has-frame");
    });
  }

  function playerFor(reel: Reel, keep: string[]): Player | null {
    const player = players[pickPlayer(heldIds(), reel.id, keep)];
    if (!player) return null;
    const isLoaded = player.reel?.id === reel.id && player.video.error === null;
    if (!isLoaded) fill(player, reel);
    return player;
  }

  async function start(player: Player): Promise<void> {
    player.video.muted = isMuted;
    try {
      await player.video.play();
    } catch (error) {
      if (player !== current) return;
      const next = afterRefusedPlay(error instanceof DOMException ? error.name : "", isMuted);
      if (next === "wait-for-tap") setPhase("blocked");
      if (next !== "play-muted") return;
      setMuted(true);
      await start(player);
    }
  }

  function preloadAhead(): void {
    if (!ahead || !current?.reel || !current.canPlayThrough || !mayPreload(navigator.connection)) return;
    playerFor(ahead, [current.reel.id, ahead.id]);
    placeVideos();
  }

  let placeOf: (id: string) => number | null = () => null;
  function placeVideos(): void {
    const screen = host.screen();
    for (const { video, reel } of players) {
      const place = reel && placeOf(reel.id);
      video.hidden = place === null;
      if (!reel || place === null) continue;
      video.style.setProperty("--place", String(place));
      video.dataset.fit = clipFit(reel, screen);
    }
  }

  async function explainBreak(player: Player, reel: Reel): Promise<void> {
    const url = host.clipUrl(reel.id);
    const status = await fetch(url, { headers: { range: "bytes=0-0" }, cache: "no-store" }).then((response) => response.status, () => null);
    if (player !== current || player.reel?.id !== reel.id) return;
    const reason = whyBroken(status);
    if (reason === "gone") host.onGone(reel.id);
    else setPhase(reason === "unplayable" ? "failed" : "blocked");
  }

  for (const player of players) {
    const { video } = player;
    const whenCurrent = (type: keyof HTMLVideoElementEventMap, react: (reel: Reel) => void) => {
      video.addEventListener(type, () => {
        if (player === current && player.reel) react(player.reel);
      });
    };
    video.addEventListener("canplaythrough", () => {
      if (player.reel) player.canPlayThrough = true;
      if (player === current) preloadAhead();
    });
    whenCurrent("playing", () => {
      if (!video.paused) setPhase("playing");
    });
    whenCurrent("waiting", () => {
      if (!isStopped(phase)) setPhase("stalled");
    });
    whenCurrent("timeupdate", () => {
      if (video.currentTime > 0) video.classList.add("has-frame");
      if (video.duration > 0) host.onProgress(video.currentTime / video.duration);
    });
    whenCurrent("loadedmetadata", () => {
      if (!hasNoPicture(video)) return;
      video.pause();
      setPhase("failed");
    });
    whenCurrent("error", (reel) => void explainBreak(player, reel));
  }

  function setMuted(muted: boolean): void {
    isMuted = muted;
    for (const { video } of players) video.muted = muted;
    host.onMuted(muted);
  }

  // An iPhone allows sound, and play() in Low Power Mode, only on elements touched during a tap, so one tap covers all three.
  function unlock(): void {
    for (const player of players) {
      if (player === current) continue;
      player.video.play().catch(() => {});
      player.video.pause();
    }
  }

  function play(): void {
    if (!current?.reel) return;
    unlock();
    if (current.video.error) fill(current, current.reel);
    if (phase !== "playing") setPhase("loading");
    void start(current);
  }

  function pause(): void {
    current?.video.pause();
    setPhase("paused");
  }

  document.addEventListener("visibilitychange", () => {
    if (!current) return;
    if (document.hidden) {
      resumesWhenVisible = !isStopped(phase) && phase !== "failed";
      current.video.pause();
    } else if (resumesWhenVisible) void start(current);
  });

  return {
    phase: () => phase,
    isMuted: () => isMuted,
    unlock,
    play,
    pause,
    // Turning the sound on or off must run inside the tap itself.
    turnSound(isOn: boolean): void {
      setMuted(!isOn);
      unlock();
      const isMeantToPlay = current !== null && !isStopped(phase) && phase !== "failed";
      if (isMeantToPlay && current) void start(current);
    },
    show(reel: Reel, neighbours: { ahead: Reel | null; behind: Reel | null }): void {
      const behindPlayer = players.find((player) => player.reel?.id === neighbours.behind?.id);
      // A clip that was still loading when the guest left it would slow this one down.
      const keptBehind = behindPlayer?.canPlayThrough && neighbours.behind ? [neighbours.behind.id] : [];
      const keep = [reel.id, ...(neighbours.ahead ? [neighbours.ahead.id] : []), ...keptBehind];
      if (current && current.reel?.id !== reel.id) current.video.pause();
      for (const index of playersToEmpty(heldIds(), keep)) {
        const player = players[index];
        if (player) empty(player);
      }
      current = playerFor(reel, keep);
      ahead = neighbours.ahead;
      if (!current) return;
      if (current.video.currentTime > 0) current.video.currentTime = 0;
      placeVideos();
      host.onProgress(0);
      if (hasNoPicture(current.video)) setPhase("failed");
      else if (host.startsByItself()) {
        setPhase("loading");
        void start(current);
      } else setPhase("blocked");
      preloadAhead();
    },
    lookAhead(reel: Reel | null): void {
      ahead = reel;
      preloadAhead();
    },
    // After the list changes, each element moves to its clip's new place.
    place(find: (id: string) => number | null): void {
      placeOf = find;
      placeVideos();
    },
    stop(): void {
      current = null;
      ahead = null;
      for (const player of players) empty(player);
    },
  };
}
