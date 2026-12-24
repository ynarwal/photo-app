import { readStored, writeStored } from "../../../client/_stored";
import { byId } from "../../../client/dom/find";
import { reloadWhenKept } from "../../../client/dom/kept-page";
import { keyAction } from "./_keys";
import { clipIn, releaseClips, type SlideMedia } from "./dom/clip-slide";
import { setUpBigScreen } from "./dom/keep-awake";
import { setUpFrameCounter } from "./dom/frame-counter";
import { setUpSlideLoader } from "./dom/slide-loader";
import { createSlideTimer } from "./dom/slide-timer";

reloadWhenKept();

const SPEED_KEY = "slideshow-seconds";
const SPEED_CHOICES = ["5", "6", "8", "12"];
const speedSelect = byId("speed", HTMLSelectElement);
const savedSpeed = readStored(() => localStorage, SPEED_KEY) ?? "";
let slideMs = (SPEED_CHOICES.includes(savedSpeed) ? Number(savedSpeed) : 6) * 1000;
speedSelect.value = String(slideMs / 1000);
document.documentElement.style.setProperty("--slide-s", slideMs / 1000 + "s");
speedSelect.onchange = () => {
  slideMs = Number(speedSelect.value) * 1000;
  writeStored(() => localStorage, SPEED_KEY, speedSelect.value);
  document.documentElement.style.setProperty("--slide-s", slideMs / 1000 + "s");
  if (started) slideTimer.waitForNext(slideMs);
  showControls();
};
const POLL_MS = 20000;
const FULL_LIST_EVERY = 5;
const HIDE_MS = 4000;
const RETRY_MS = 2000;

const BASE = document.documentElement.dataset.base!;
const slides = document.querySelectorAll<HTMLElement>("#stage .slide");
const controls = byId("controls");
const emptyNote = byId("empty");
const pauseButton = byId("pause");
const nextButton = byId("next");
const credit = byId("credit");
const namesButton = byId("names");
const NAMES_KEY = "slideshow-names-off";
const firstNames = new Map<string, string>();
let showNames = readStored(() => localStorage, NAMES_KEY) !== "1";
const highlightsButton = byId("highlights");
const highlightsFallback = byId("highlights-fallback");
const HIGHLIGHTS_KEY = "slideshow-highlights-only";
let highlightsOnly = readStored(() => localStorage, HIGHLIGHTS_KEY) === "1";
const albumSelect = document.getElementById("album") as HTMLSelectElement | null;
const ALBUM_KEY = "slideshow-album-" + document.documentElement.dataset.base;
const albumOf = new Map<string, string>();
const portraitOf = new Map<string, boolean>();
const clipIds = new Set<string>();
let albumFilter = "";
if (albumSelect) {
  const saved = readStored(() => localStorage, ALBUM_KEY) ?? "";
  const exists = [...albumSelect.options].some((o) => o.value === saved);
  albumFilter = exists ? saved : "";
  albumSelect.value = albumFilter;
  albumSelect.onchange = () => {
    albumFilter = albumSelect.value;
    writeStored(() => localStorage, ALBUM_KEY, albumFilter);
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
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let started = false;
let upcoming: Promise<SlideMedia[]> | undefined;

const setFrameCounter = setUpFrameCounter();

let pollCount = 0;
async function poll() {
  try {
    const newest = allIds[allIds.length - 1];
    const isFull = pollCount % FULL_LIST_EVERY === 0 || newest === undefined;
    const query = isFull ? "" : "?after=" + encodeURIComponent(newest);
    const res = await fetch(BASE + "/slideshow/photos" + query, { cache: "no-cache" });
    if (!res.ok) return;
    const feed = (await res.json()) as { ids: string[]; starred: string[]; photos: { id: string; name: string; album: string; w?: number; h?: number; ms?: number }[]; revealed: boolean };
    if (!feed.revealed) return location.reload();
    for (const p of feed.photos) {
      firstNames.set(p.id, p.name.trim().split(/\s+/)[0] ?? "");
      albumOf.set(p.id, p.album);
      if (p.ms !== undefined) clipIds.add(p.id);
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

function nextId(): string | undefined {
  if (leftover) {
    const id = leftover;
    leftover = undefined;
    return id;
  }
  return fresh.length ? fresh.shift() : loop[pos++ % loop.length];
}

const loadSlide = setUpSlideLoader({
  BASE,
  portraitOf,
  clipIds,
  nextId,
  putBack: (id) => {
    leftover = id;
  },
});

const CARD_MS = 8000;
const cardEvery = Number(new URLSearchParams(location.search).get("card-every")) || 20;
const card = byId("card");
let shownSinceCard = 0;

const slideTimer = createSlideTimer(() => void advance());

async function advance() {
  slideTimer.stop();
  if (!card.hidden) card.hidden = true;
  else if (shownSinceCard >= cardEvery) {
    shownSinceCard = 0;
    card.hidden = false;
    slideTimer.show(null, slideMs);
    slideTimer.waitForNext(CARD_MS);
    return;
  }
  const mine = ++generation;
  const preloaded = upcoming;
  upcoming = undefined;
  const loaded = preloaded ? await preloaded : [];
  let photos = loaded.filter((img) => known.has(img.dataset.id!));
  if (!photos.length || mine !== generation) releaseClips(loaded);
  if (mine !== generation) return;
  if (!photos.length) photos = await loadSlide();
  if (mine !== generation) return releaseClips(photos);
  if (photos.length) {
    const back = slides[1 - front]!;
    releaseClips(back.children);
    back.replaceChildren(...photos);
    const clip = clipIn(photos);
    onScreen = new Set(photos.map((img) => img.dataset.id!));
    shownSinceCard += photos.length;
    updateCredit();
    back.classList.remove("zoom");
    back.offsetWidth;
    back.classList.toggle("zoom", clip === null);
    slideTimer.show(clip, slideMs);
    for (const img of slides[front]!.children) img.classList.remove("on");
    for (const img of photos) img.classList.add("on");
    front = 1 - front;
    upcoming = loadSlide();
  }
  if (!photos.length && !loop.length) {
    slideTimer.show(null, slideMs);
    for (const img of slides[front]!.children) img.classList.remove("on");
    onScreen = new Set();
    updateCredit();
    emptyNote.hidden = false;
  }
  if (photos.length) emptyNote.hidden = true;
  slideTimer.waitForNext(photos.length ? slideMs : RETRY_MS);
}

function updateCredit() {
  const names = new Set([...onScreen].map((id) => firstNames.get(id) ?? "").filter(Boolean));
  credit.textContent = "by " + [...names].join(" & ");
  credit.hidden = !showNames || names.size === 0;
}

namesButton.onclick = () => {
  showNames = !showNames;
  writeStored(() => localStorage, NAMES_KEY, showNames ? "" : "1");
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
  writeStored(() => localStorage, HIGHLIGHTS_KEY, highlightsOnly ? "1" : "");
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
  if (paused) return slideTimer.pause();
  slideTimer.resume(slideMs);
  if (started) slideTimer.waitForNext(slideMs);
}

function showControlsUnlessOnThem(e: Event) {
  if (!controls.contains(e.target as Node)) showControls();
}
document.addEventListener("click", showControlsUnlessOnThem);
document.addEventListener("mousemove", showControls);
document.addEventListener("keydown", (e) => {
  showControls();
  const focusedTag = e.target instanceof Element ? e.target.tagName : "";
  const action = keyAction(e.key, focusedTag);
  if (action === "next" && started) advance();
  if (action === "toggle-pause") togglePause();
});
pauseButton.onclick = () => {
  togglePause();
  showControls();
};
nextButton.onclick = () => {
  if (started) advance();
  showControls();
};

setUpBigScreen();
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
