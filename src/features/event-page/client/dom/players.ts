import { pickPlayer, playersToEmpty, mayPreload } from "../_player-pool";
import { afterRefusedPlay, isStopped, whyBroken, type Phase } from "../_playback";

const PLAYER_COUNT = 3;

export type Clip = { id: string; label: string };
type Player = { video: HTMLVideoElement; clip: Clip | null; canPlayThrough: boolean };
type PlayersHost = {
  slide: HTMLElement;
  clipUrl(id: string): string;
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

// Three video elements, shared by all the videos, so a phone never holds more than three decoders and three downloads.
export function createPlayers(host: PlayersHost) {
  const players: Player[] = Array.from({ length: PLAYER_COUNT }, () => ({ video: createVideo(), clip: null, canPlayThrough: false }));
  host.slide.append(...players.map((player) => player.video));
  let current: Player | null = null;
  let ahead: Clip | null = null;
  let phase: Phase = "loading";
  let isMuted = true;
  let resumesLater = false;

  const heldIds = () => players.map((player) => player.clip?.id ?? null);

  function setPhase(next: Phase): void {
    phase = next;
    host.onPhase(next);
  }

  function empty(player: Player): void {
    player.clip = null;
    player.canPlayThrough = false;
    player.video.pause();
    player.video.classList.remove("has-frame");
    if (!player.video.hasAttribute("src")) return;
    // Without load() the browser keeps the download and the decoder.
    player.video.removeAttribute("src");
    player.video.load();
  }

  function fill(player: Player, clip: Clip): void {
    empty(player);
    const { video } = player;
    player.clip = clip;
    video.setAttribute("aria-label", clip.label);
    video.dataset.id = clip.id;
    video.preload = "auto";
    video.src = host.clipUrl(clip.id);
    if (!("requestVideoFrameCallback" in video)) return;
    video.requestVideoFrameCallback(() => {
      if (player.clip?.id === clip.id) video.classList.add("has-frame");
    });
  }

  function playerFor(clip: Clip, keep: string[]): Player | null {
    const player = players[pickPlayer(heldIds(), clip.id, keep)];
    if (!player) return null;
    const isLoaded = player.clip?.id === clip.id && player.video.error === null;
    if (!isLoaded) fill(player, clip);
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
    if (!ahead || !current?.clip || !current.canPlayThrough || !mayPreload(navigator.connection)) return;
    playerFor(ahead, [current.clip.id, ahead.id]);
  }

  async function explainBreak(player: Player, clip: Clip): Promise<void> {
    const url = host.clipUrl(clip.id);
    const status = await fetch(url, { headers: { range: "bytes=0-0" }, cache: "no-store" }).then((response) => response.status, () => null);
    if (player !== current || player.clip?.id !== clip.id) return;
    const reason = whyBroken(status);
    if (reason === "gone") host.onGone(clip.id);
    else setPhase(reason === "unplayable" ? "failed" : "blocked");
  }

  for (const player of players) {
    const { video } = player;
    const whenCurrent = (type: keyof HTMLVideoElementEventMap, react: (clip: Clip) => void) => {
      video.addEventListener(type, () => {
        if (player === current && player.clip) react(player.clip);
      });
    };
    video.addEventListener("canplaythrough", () => {
      if (player.clip) player.canPlayThrough = true;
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
    whenCurrent("error", (clip) => void explainBreak(player, clip));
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
    if (!current?.clip) return;
    unlock();
    if (current.video.error) fill(current, current.clip);
    if (phase !== "playing") setPhase("loading");
    void start(current);
  }

  function pause(): void {
    current?.video.pause();
    setPhase("paused");
  }

  function suspend(): void {
    if (!current) return;
    resumesLater = !isStopped(phase) && phase !== "failed";
    current.video.pause();
  }

  function resume(): void {
    if (current && resumesLater && !document.hidden) void start(current);
  }

  document.addEventListener("visibilitychange", () => (document.hidden ? suspend() : resume()));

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
    show(clip: Clip, neighbours: { ahead: Clip | null; behind: Clip | null }): void {
      const behindPlayer = players.find((player) => player.clip?.id === neighbours.behind?.id);
      // A clip that was still loading when the guest left it would slow this one down.
      const keptBehind = behindPlayer?.canPlayThrough && neighbours.behind ? [neighbours.behind.id] : [];
      const keep = [clip.id, ...(neighbours.ahead ? [neighbours.ahead.id] : []), ...keptBehind];
      if (current && current.clip?.id !== clip.id) current.video.pause();
      for (const index of playersToEmpty(heldIds(), keep)) {
        const player = players[index];
        if (player) empty(player);
      }
      current = playerFor(clip, keep);
      for (const player of players) player.video.classList.toggle("shown", player === current);
      ahead = neighbours.ahead;
      if (!current) return;
      if (current.video.currentTime > 0) current.video.currentTime = 0;
      host.onProgress(0);
      if (hasNoPicture(current.video)) setPhase("failed");
      else if (host.startsByItself()) {
        setPhase("loading");
        void start(current);
      } else setPhase("blocked");
      preloadAhead();
    },
    lookAhead(clip: Clip | null): void {
      ahead = clip;
      preloadAhead();
    },
    suspend,
    resume,
    // What the guest sees of the clip, once its first frame has been drawn.
    picture: () => (current?.video.classList.contains("has-frame") ? current.video : null),
    stop(): void {
      current = null;
      ahead = null;
      for (const player of players) {
        player.video.classList.remove("shown");
        empty(player);
      }
    },
  };
}
