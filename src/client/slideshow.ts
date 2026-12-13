const SPEED_KEY = "slideshow-seconds";
const SPEED_CHOICES = ["5", "6", "8", "12"];
const speedSelect = document.getElementById("speed") as HTMLSelectElement;
const savedSpeed = localStorage.getItem(SPEED_KEY) ?? "";
let slideMs = (SPEED_CHOICES.includes(savedSpeed) ? Number(savedSpeed) : 6) * 1000;
speedSelect.value = String(slideMs / 1000);
document.documentElement.style.setProperty("--slide-s", slideMs / 1000 + "s");
speedSelect.onchange = () => {
  slideMs = Number(speedSelect.value) * 1000;
  localStorage.setItem(SPEED_KEY, speedSelect.value);
  document.documentElement.style.setProperty("--slide-s", slideMs / 1000 + "s");
  if (started && !paused) {
    clearTimeout(timer);
    timer = setTimeout(advance, slideMs);
  }
  showControls();
};
const POLL_MS = 20000;
const FULL_LIST_EVERY = 5;
const HIDE_MS = 4000;
const RETRY_MS = 2000;
const WIDE_ASPECT = 2.4;

const BASE = document.documentElement.dataset.base!;
const slides = document.querySelectorAll<HTMLElement>("#stage .slide");
const controls = document.getElementById("controls")!;
const emptyNote = document.getElementById("empty")!;
const pauseButton = document.getElementById("pause")!;
const nextButton = document.getElementById("next")!;
const credit = document.getElementById("credit")!;
const namesButton = document.getElementById("names")!;
const NAMES_KEY = "slideshow-names-off";
const firstNames = new Map<string, string>();
let showNames = localStorage.getItem(NAMES_KEY) !== "1";
const highlightsButton = document.getElementById("highlights")!;
const highlightsFallback = document.getElementById("highlights-fallback")!;
const HIGHLIGHTS_KEY = "slideshow-highlights-only";
let highlightsOnly = localStorage.getItem(HIGHLIGHTS_KEY) === "1";
const albumSelect = document.getElementById("album") as HTMLSelectElement | null;
const ALBUM_KEY = "slideshow-album-" + document.documentElement.dataset.base;
const albumOf = new Map<string, string>();
const portraitOf = new Map<string, boolean>();
let albumFilter = "";
if (albumSelect) {
  const saved = localStorage.getItem(ALBUM_KEY) ?? "";
  const exists = [...albumSelect.options].some((o) => o.value === saved);
  albumFilter = exists ? saved : "";
  albumSelect.value = albumFilter;
  albumSelect.onchange = () => {
    albumFilter = albumSelect.value;
    if (albumFilter) localStorage.setItem(ALBUM_KEY, albumFilter);
    else localStorage.removeItem(ALBUM_KEY);
    applyFeed();
    showControls();
  };
}
let allIds: string[] = [];
let starredIds: string[] = [];
const known = new Set<string>();
let loop: string[] = [];
let fresh: string[] = [];
let leftover: string | undefined;
let onScreen = new Set<string>();
let pos = 0;
let front = 0;
let generation = 0;
let paused = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let started = false;
let upcoming: Promise<HTMLImageElement[]> | undefined;

const frameCounter = document.getElementById("frame-counter")!;
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");
const COUNTER_STEP_MS = 180;
const COUNTER_MAX_STEPS = 5;
let counterShown = 0;
let counterRolling: ReturnType<typeof setInterval> | undefined;
function showFrameCounter(n: number) {
  counterShown = n;
  frameCounter.hidden = false;
  frameCounter.textContent = String(n).padStart(3, "0");
  frameCounter.setAttribute("aria-label", n + (n === 1 ? " photo" : " photos"));
}
function setFrameCounter(n: number) {
  clearInterval(counterRolling);
  if (REDUCED_MOTION.matches || n <= counterShown || n - counterShown > COUNTER_MAX_STEPS) {
    showFrameCounter(n);
    return;
  }
  counterRolling = setInterval(() => {
    showFrameCounter(counterShown + 1);
    if (counterShown >= n) clearInterval(counterRolling);
  }, COUNTER_STEP_MS);
}

let pollCount = 0;
async function poll() {
  try {
    const newest = allIds[allIds.length - 1];
    const isFull = pollCount % FULL_LIST_EVERY === 0 || newest === undefined;
    const query = isFull ? "" : "?after=" + encodeURIComponent(newest);
    const res = await fetch(BASE + "/slideshow/photos" + query, { cache: "no-cache" });
    if (!res.ok) return;
    const feed = (await res.json()) as { ids: string[]; starred: string[]; photos: { id: string; name: string; album: string; w?: number; h?: number }[]; revealed: boolean };
    if (!feed.revealed) return location.reload();
    for (const p of feed.photos) {
      firstNames.set(p.id, p.name.trim().split(/\s+/)[0] ?? "");
      albumOf.set(p.id, p.album);
      if (p.w && p.h) portraitOf.set(p.id, p.h > p.w);
    }
    pollCount++;
    if (isFull) {
      allIds = feed.ids;
      starredIds = feed.starred;
    } else {
      const have = new Set(allIds);
      allIds = [...allIds, ...feed.ids.filter((id) => !have.has(id))];
      starredIds = [...new Set([...starredIds, ...feed.starred])];
    }
    setFrameCounter(allIds.length);
    applyFeed();
    if (!started && loop.length === 0) emptyNote.hidden = false;
  } catch {}
}

function applyFeed() {
  const inAlbum = (id: string) => albumFilter === "" || albumOf.get(id) === albumFilter;
  const albumIds = allIds.filter(inAlbum);
  const albumStarred = starredIds.filter(inAlbum);
  const useHighlights = highlightsOnly && albumStarred.length > 0;
  highlightsFallback.hidden = !highlightsOnly || useHighlights;
  const ids = useHighlights ? albumStarred : albumIds;
  const current = new Set(ids);
  const removed = [...known].filter((id) => !current.has(id));
  if (removed.length) {
    const isOnScreen = removed.some((id) => onScreen.has(id));
    for (const id of removed) known.delete(id);
    loop = loop.filter((id) => current.has(id));
    fresh = fresh.filter((id) => current.has(id));
    if (leftover && !current.has(leftover)) leftover = undefined;
    if (isOnScreen && started) advance();
  }
  for (const id of ids) {
    if (known.has(id)) continue;
    known.add(id);
    loop.push(id);
    if (started) fresh.push(id);
  }
  if (!started && loop.length) {
    started = true;
    emptyNote.hidden = true;
    advance();
  }
}

function isPortrait(img: HTMLImageElement) {
  return img.naturalHeight > img.naturalWidth;
}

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

function nextId(): string | undefined {
  if (leftover) {
    const id = leftover;
    leftover = undefined;
    return id;
  }
  return fresh.length ? fresh.shift() : loop[pos++ % loop.length];
}

// Portrait photos share a landscape screen; a landscape photo always gets a slide to itself.
async function loadSlide(): Promise<HTMLImageElement[]> {
  const isLandscapeScreen = innerWidth > innerHeight;
  const isVeryWide = innerWidth / innerHeight >= WIDE_ASPECT;
  const maxAcross = !isLandscapeScreen ? 1 : isVeryWide ? 3 : 2;
  const photos: HTMLImageElement[] = [];
  const used = new Set<string>();
  let failures = 0;
  while (photos.length < maxAcross) {
    const id = nextId();
    if (!id) break;
    if (used.has(id)) {
      leftover = id;
      break;
    }
    const isFirst = photos.length === 0;
    const isKnownLandscape = portraitOf.get(id) === false;
    if (!isFirst && isKnownLandscape) {
      leftover = id;
      break;
    }
    const img = await loadPhoto(id);
    if (!img) {
      failures++;
      if (failures >= loop.length + fresh.length + 1) break;
      continue;
    }
    if (!isFirst && !isPortrait(img)) {
      leftover = id;
      break;
    }
    used.add(id);
    photos.push(img);
    if (!isPortrait(img)) break;
  }
  return photos;
}

const CARD_MS = 8000;
const cardEvery = Number(new URLSearchParams(location.search).get("card-every")) || 20;
const card = document.getElementById("card")!;
let shownSinceCard = 0;

async function advance() {
  clearTimeout(timer);
  if (!card.hidden) card.hidden = true;
  else if (shownSinceCard >= cardEvery) {
    shownSinceCard = 0;
    card.hidden = false;
    if (!paused) timer = setTimeout(advance, CARD_MS);
    return;
  }
  const mine = ++generation;
  const preloaded = upcoming;
  upcoming = undefined;
  let photos = preloaded ? (await preloaded).filter((img) => known.has(img.dataset.id!)) : [];
  if (mine !== generation) return;
  if (!photos.length) photos = await loadSlide();
  if (mine !== generation) return;
  if (photos.length) {
    const back = slides[1 - front]!;
    back.replaceChildren(...photos);
    onScreen = new Set(photos.map((img) => img.dataset.id!));
    shownSinceCard += photos.length;
    updateCredit();
    back.classList.remove("zoom");
    back.offsetWidth;
    back.classList.add("zoom");
    for (const img of slides[front]!.children) img.classList.remove("on");
    for (const img of photos) img.classList.add("on");
    front = 1 - front;
    upcoming = loadSlide();
  }
  if (!photos.length && !loop.length) {
    for (const img of slides[front]!.children) img.classList.remove("on");
    onScreen = new Set();
    updateCredit();
    emptyNote.hidden = false;
  }
  if (photos.length) emptyNote.hidden = true;
  if (!paused) timer = setTimeout(advance, photos.length ? slideMs : RETRY_MS);
}

function updateCredit() {
  const names = new Set([...onScreen].map((id) => firstNames.get(id) ?? "").filter(Boolean));
  credit.textContent = "by " + [...names].join(" & ");
  credit.hidden = !showNames || names.size === 0;
}

namesButton.onclick = () => {
  showNames = !showNames;
  if (showNames) localStorage.removeItem(NAMES_KEY);
  else localStorage.setItem(NAMES_KEY, "1");
  namesButton.textContent = showNames ? "Names: on" : "Names: off";
  namesButton.setAttribute("aria-pressed", String(showNames));
  updateCredit();
  showControls();
};
namesButton.textContent = showNames ? "Names: on" : "Names: off";
namesButton.setAttribute("aria-pressed", String(showNames));

function showHighlightsState() {
  highlightsButton.textContent = highlightsOnly ? "Highlights only: on" : "Highlights only: off";
  highlightsButton.setAttribute("aria-pressed", String(highlightsOnly));
}
highlightsButton.onclick = () => {
  highlightsOnly = !highlightsOnly;
  if (highlightsOnly) localStorage.setItem(HIGHLIGHTS_KEY, "1");
  else localStorage.removeItem(HIGHLIGHTS_KEY);
  showHighlightsState();
  poll();
  showControls();
};
showHighlightsState();

function showControls() {
  controls.hidden = false;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    controls.hidden = true;
  }, HIDE_MS);
}

function togglePause() {
  paused = !paused;
  pauseButton.textContent = paused ? "Play" : "Pause";
  if (paused) clearTimeout(timer);
  else if (started) timer = setTimeout(advance, slideMs);
}

function showControlsUnlessOnThem(e: Event) {
  if (!controls.contains(e.target as Node)) showControls();
}
document.addEventListener("click", showControlsUnlessOnThem);
document.addEventListener("mousemove", showControls);
document.addEventListener("keydown", (e) => {
  showControls();
  if (e.key === "ArrowRight" && started) advance();
  if (e.key === " ") togglePause();
});
pauseButton.onclick = () => {
  togglePause();
  showControls();
};
nextButton.onclick = () => {
  if (started) advance();
  showControls();
};

async function keepAwake() {
  try {
    if (navigator.wakeLock && document.visibilityState === "visible") await navigator.wakeLock.request("screen");
  } catch {}
}
document.addEventListener("visibilitychange", keepAwake);
document.addEventListener(
  "click",
  () => {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
  },
  { once: true },
);
keepAwake();
const sampleIds = document.documentElement.dataset.sampleIds;
if (sampleIds) {
  for (const id of sampleIds.split(",")) {
    known.add(id);
    loop.push(id);
  }
  setFrameCounter(loop.length);
  started = true;
  emptyNote.hidden = true;
  advance();
} else {
  poll();
  setInterval(poll, POLL_MS);
}
