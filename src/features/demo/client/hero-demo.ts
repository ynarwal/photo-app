import { keepEventName } from "../../../client/dom/event-name-draft";
import { FORMATIONS, TABLE, type Formation, type Place } from "../formations";
import { dealPhotos, type LandingSample } from "../landing-sample";
import type { SampleKind } from "../sample-kinds";
import { TOUR_EVERY_MS, filledNews, frameCount, isOnTable, shapeNews, tourStops } from "./_hero-demo";
import { isKindPage } from "./_landing-kind";
import { spell } from "./_spell";
import { find } from "./dom/find";
import { allSamples, chooseKind, chosenSample } from "./dom/landing-kind";
import { arrange, carry, closePhoto, fillGap, placeOf, pointOnTable, startTable } from "./dom/photo-table";

const FETCH_BEFORE_MS = 1500;
const NEWS_AFTER_MS = 700;
const DRAG_STARTS_AFTER_PX = 6;
const LEADING_SPACE_PX = 60;
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");

const hero = find<HTMLElement>(document, ".hero-play");
const gap = find<HTMLButtonElement>(hero, "#add");
const kinds = find<HTMLElement>(hero, ".hero-kinds");
const switcher = find<HTMLElement>(kinds, ".hero-tabs");
const typed = find<HTMLInputElement>(kinds, ".hero-typed");
const pause = find<HTMLButtonElement>(hero, ".tour-pause");
const name = find<HTMLElement>(hero, ".table-name");
const counter = find<HTMLElement>(hero, "#counter");
const says = find<HTMLElement>(hero, ".table-says");
const news = find<HTMLElement>(hero, "#hero-news");
const own = find<HTMLButtonElement>(hero, ".own");
const ownFile = find<HTMLInputElement>(hero, ".own-file");
const create = find<HTMLAnchorElement>(document, ".hero-create a");
const createLabel = find<HTMLElement>(create, "span");
const loosePhotos = [...hero.querySelectorAll<HTMLButtonElement>(".loose")];
const createWords = createLabel.textContent;

let formation: Formation = FORMATIONS[chosenSample().kind];
let shown: SampleKind | "typed" = chosenSample().kind;
let touring = 0;
let announcing = 0;

const addresses = ({ photos }: LandingSample) => photos.map(({ src }) => src);

function countPhotos(photos: number): void {
  const { digits, label } = frameCount(photos);
  counter.textContent = digits;
  counter.setAttribute("aria-label", label);
}

function setTable(next: Formation, shape: string, title: string, photos: string[], gapWords: string): void {
  formation = next;
  name.textContent = title;
  says.textContent = gapWords;
  countPhotos(next.count - 1);
  for (const loose of loosePhotos) loose.disabled = false;
  arrange(next, shape, photos);
}

function showKind(sample: LandingSample): void {
  if (shown === sample.kind) return;
  shown = sample.kind;
  const choice = find<HTMLInputElement>(switcher, `[value="${sample.kind}"]`);
  choice.checked = true;
  kinds.scrollTo({ left: choice.getBoundingClientRect().left - switcher.getBoundingClientRect().left - LEADING_SPACE_PX, behavior: REDUCED_MOTION.matches ? "auto" : "smooth" });
  dealPhotos(addresses(sample)).toSend.forEach((src, i) => {
    const loose = loosePhotos[i];
    if (!loose) return;
    loose.dataset.src = src;
    find<HTMLImageElement>(loose, "img").src = `${src}/thumb`;
  });
  setTable(FORMATIONS[sample.kind], sample.kind, sample.name, addresses(sample), sample.gap);
}

function fetchPhotos(sample: LandingSample): void {
  for (const src of addresses(sample)) new Image().src = `${src}/thumb`;
}

function showTyped(): void {
  const title = typed.value.trim();
  clearTimeout(announcing);
  createLabel.textContent = title === "" ? createWords : `Create “${title}”`;
  if (title === "") return showKind(chosenSample());
  const spelling = spell(title);
  if (spelling) {
    shown = "typed";
    for (const choice of switcher.querySelectorAll<HTMLInputElement>("input")) choice.checked = false;
    setTable(spelling, "typed", title, allSamples().flatMap(addresses), "One photo short. Drop yours in.");
  }
  name.textContent = title;
  announcing = setTimeout(() => { news.textContent = shapeNews(title, formation.count - 1); }, NEWS_AFTER_MS);
}

function fill(src: string, from: Place, isOwnPhoto = false): void {
  fillGap(src, from);
  countPhotos(formation.count);
  says.textContent = "That’s everyone.";
  news.textContent = filledNews(formation.count, isOwnPhoto);
}

function sendLoose(loose: HTMLButtonElement, from = placeOf(loose)): void {
  const hadFocus = document.activeElement === loose || document.activeElement === gap;
  for (const other of loosePhotos) other.disabled = other === loose;
  if (hadFocus) loosePhotos.find((other) => !other.disabled)?.focus({ preventScroll: true });
  fill(loose.dataset.src ?? "", from);
}

async function sendOwnPhoto(file: File): Promise<void> {
  const src = URL.createObjectURL(file);
  const photo = new Image();
  photo.src = src;
  const canShow = await photo.decode().then(() => true, () => false);
  if (!canShow) {
    URL.revokeObjectURL(src);
    says.textContent = "This browser can’t show that photo. Try another one.";
    news.textContent = says.textContent;
    return;
  }
  for (const loose of loosePhotos) loose.disabled = false;
  fill(src, placeOf(own), true);
}

// A drag that never leaves the spot is a tap, and the button's own click sends it.
function letDrag(loose: HTMLButtonElement): void {
  let wasDragged = false;
  loose.addEventListener("click", () => {
    if (!wasDragged) sendLoose(loose);
    wasDragged = false;
  });
  loose.addEventListener("pointerdown", (start) => {
    wasDragged = false;
    const home = placeOf(loose);
    const letGo = new AbortController();
    let carried: ReturnType<typeof carry> | null = null;
    loose.setPointerCapture(start.pointerId);
    loose.addEventListener("pointermove", (move) => {
      const isDrag = Math.hypot(move.clientX - start.clientX, move.clientY - start.clientY) > DRAG_STARTS_AFTER_PX;
      if (!carried && !isDrag) return;
      wasDragged = true;
      carried ??= carry(loose.dataset.src ?? "", home);
      loose.classList.add("lifted");
      carried.moveTo(pointOnTable(move.clientX, move.clientY));
    }, { signal: letGo.signal });
    const drop = (isCancelled: boolean) => {
      letGo.abort();
      loose.classList.remove("lifted");
      const place = carried?.putDown();
      if (place && !isCancelled && isOnTable(place, TABLE)) sendLoose(loose, place);
    };
    loose.addEventListener("pointerup", () => drop(false), { signal: letGo.signal });
    loose.addEventListener("pointercancel", () => drop(true), { signal: letGo.signal });
  });
}

function startTour(): void {
  const stops = tourStops(allSamples(), chosenSample());
  const firstTouch = new AbortController();
  const end = () => {
    clearTimeout(touring);
    firstTouch.abort();
    pause.hidden = true;
    if (shown !== "typed") chooseKind(shown);
  };
  const waitForNext = () => {
    touring = setTimeout(() => {
      const next = stops.shift();
      if (!next) return end();
      fetchPhotos(next);
      touring = setTimeout(() => {
        showKind(next);
        if (stops.length === 0) return end();
        waitForNext();
      }, FETCH_BEFORE_MS);
    }, TOUR_EVERY_MS - FETCH_BEFORE_MS);
  };
  // The button waits for its whole click: hidden any sooner, the tap would land on the photo under it.
  const endUnlessPausing = (event: Event) => {
    const isOnPause = event.target instanceof Node && pause.contains(event.target);
    if (!isOnPause) end();
  };
  const options = { signal: firstTouch.signal, passive: true };
  for (const touch of ["pointerdown", "keydown", "wheel", "touchstart", "focusin"]) addEventListener(touch, endUnlessPausing, { ...options, capture: true });
  pause.addEventListener("click", end, options);
  addEventListener("scroll", end, options);
  pause.hidden = false;
  waitForNext();
}

startTable(formation);
loosePhotos.forEach(letDrag);

const firstReach = new AbortController();
for (const reach of ["pointerenter", "touchstart", "focusin"]) {
  kinds.addEventListener(reach, () => {
    firstReach.abort();
    allSamples().filter((sample) => sample !== chosenSample()).forEach(fetchPhotos);
  }, { signal: firstReach.signal, passive: true });
}

switcher.addEventListener("change", () => {
  typed.value = "";
  createLabel.textContent = createWords;
  chooseKind(find<HTMLInputElement>(switcher, "input:checked").value);
  const sample = chosenSample();
  showKind(sample);
  news.textContent = shapeNews(sample.name, formation.count - 1);
});
typed.addEventListener("input", showTyped);
typed.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.isComposing) create.focus();
});
create.addEventListener("click", () => {
  if (typed.value.trim() !== "") keepEventName(typed);
});
gap.addEventListener("click", () => {
  const next = loosePhotos.find((loose) => !loose.disabled);
  if (next) sendLoose(next);
});
own.addEventListener("click", () => ownFile.click());
ownFile.addEventListener("change", () => {
  const file = ownFile.files?.[0];
  ownFile.value = "";
  if (file) void sendOwnPhoto(file);
});
hero.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closePhoto();
});
// Safari on an iPhone sends no click for a tap on plain page, and a touch that scrolls ends without a pointerup.
document.addEventListener("pointerup", ({ target }) => {
  const isOnPhoto = target instanceof Element && target.closest(".snap") !== null;
  if (!isOnPhoto) closePhoto();
});

if (!REDUCED_MOTION.matches && !isKindPage(location.pathname)) startTour();
