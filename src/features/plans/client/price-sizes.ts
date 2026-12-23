import { closest, find } from "../../../client/dom/find";
import { clamp, draggedTo, glideAt, moveDrag, positionAtScroll, readoutAt, settleAfterDrag, startDrag, startGlide, type Drag } from "./_price-sizes";
import { photoSheet } from "./dom/photo-sheet";

const DRAG_PX_PER_SIZE = 180;
const ANNOUNCE_AFTER_MS = 400;

const section = find(document, ".price-sizes");
const row = find(section, ".size-row");
const canvas = find(section, "canvas", HTMLCanvasElement);
const announcement = find(section, ".settled-size");
const sizes = [...row.querySelectorAll("input")].map((input) => ({ input, card: closest(input, ".size"), readout: find(section, `.read[data-size="${input.value}"]`) }));
const last = sizes.length - 1;
const sheet = photoSheet(canvas, sizes.map(({ input }) => Number(input.value)));
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const checkedPlace = () => Math.max(0, sizes.findIndex(({ input }) => input.checked));

let position = checkedPlace();
let announced = position;
let announceTimer = 0;
let glideFrame = 0;
let scrollStep = 0;
let drag: (Drag & { pointer: number; surface: HTMLElement }) | null = null;
let isEndOfDrag = false;

const isCarousel = () => scrollStep > 0;

function check(place: number): void {
  const input = sizes[place]?.input;
  if (!input) return;
  input.checked = true;
  // Arrow keys move on from the focused size, so focus follows the checked one.
  const isOnAnother = row.contains(document.activeElement) && document.activeElement !== input;
  if (isOnAnother) input.focus({ preventScroll: true });
}

function announce(): void {
  const place = Math.round(position);
  const readout = sizes[place]?.readout;
  if (!readout || place === announced || drag?.hasMoved) return;
  announced = place;
  announcement.textContent = [...readout.children].map((line) => line.textContent).join(". ");
}

function announceSoon(): void {
  clearTimeout(announceTimer);
  announceTimer = setTimeout(announce, ANNOUNCE_AFTER_MS);
}

// Everything on screen follows this one position.
function show(wanted: number): void {
  position = reducedMotion.matches ? Math.round(wanted) : wanted;
  const nearest = Math.round(position);
  sizes.forEach(({ card, readout }, place) => {
    const { isShown, opacity, slide } = readoutAt(place, position);
    readout.style.visibility = isShown ? "visible" : "hidden";
    readout.style.opacity = String(opacity);
    readout.style.transform = `translateX(${slide}px)`;
    card.style.setProperty("--away", String(clamp(Math.abs(place - position), 0, 1)));
    card.toggleAttribute("data-near", place === nearest);
  });
  if (!glideFrame) check(nearest);
  sheet.paint(position);
  announceSoon();
}

function moveTo(wanted: number): void {
  show(wanted);
  if (isCarousel()) row.scrollLeft = position * scrollStep;
}

function stopGlide(): void {
  cancelAnimationFrame(glideFrame);
  glideFrame = 0;
  row.style.scrollSnapType = "";
}

function glideTo(place: number): void {
  stopGlide();
  check(place);
  if (reducedMotion.matches) {
    moveTo(place);
    return;
  }
  row.style.scrollSnapType = "none";
  const glide = startGlide(position, place, performance.now());
  const step = (now: number): void => {
    const next = glideAt(glide, now);
    if (next.isDone) glideFrame = 0;
    else glideFrame = requestAnimationFrame(step);
    moveTo(next.position);
    if (next.isDone) row.style.scrollSnapType = "";
  };
  glideFrame = requestAnimationFrame(step);
}

row.addEventListener("change", (event) => glideTo(sizes.findIndex(({ input }) => input === event.target)));
row.addEventListener(
  "scroll",
  () => {
    if (!glideFrame && !drag?.hasMoved && isCarousel()) show(positionAtScroll(row.scrollLeft, scrollStep, last));
  },
  { passive: true },
);

// Dragging the photos, or the cards with a mouse, moves through the sizes. A finger on the cards scrolls them by itself.
function press(event: PointerEvent, surface: HTMLElement): void {
  const isFixedRow = surface === row && !isCarousel();
  if (drag || event.button !== 0 || isFixedRow) return;
  stopGlide();
  const scrollsByItself = surface === row && event.pointerType !== "mouse";
  if (scrollsByItself) return;
  drag = { ...startDrag(event.clientX, event.timeStamp, position), pointer: event.pointerId, surface };
}

function move(event: PointerEvent): void {
  if (drag?.pointer !== event.pointerId) return;
  if (event.buttons === 0) {
    release(event);
    return;
  }
  const isStart = !drag.hasMoved;
  drag = { ...drag, ...moveDrag(drag, event.clientX, event.timeStamp) };
  if (!drag.hasMoved) return;
  if (isStart) {
    drag.surface.setPointerCapture(event.pointerId);
    row.style.scrollSnapType = "none";
  }
  moveTo(draggedTo(drag, isCarousel() ? scrollStep : DRAG_PX_PER_SIZE, last));
}

// The click that ends a drag picks nothing, and the arrow keys carry on from the size it left.
function finishDrag(): void {
  isEndOfDrag = true;
  setTimeout(() => (isEndOfDrag = false));
  sizes[Math.round(position)]?.input.focus({ preventScroll: true, focusVisible: false });
}

function release(event: PointerEvent): void {
  if (drag?.pointer !== event.pointerId) return;
  const ended = drag;
  drag = null;
  if (ended.hasMoved) finishDrag();
  // The browser takes the pointer away to scroll the page, which is no flick.
  const speed = event.type === "pointercancel" ? 0 : ended.speed;
  const place = ended.hasMoved ? settleAfterDrag({ ...ended, speed }, position, event.timeStamp, last) : checkedPlace();
  if (place === position) row.style.scrollSnapType = "";
  else glideTo(place);
  announceSoon();
}

for (const surface of [canvas, row]) surface.addEventListener("pointerdown", (event) => press(event, surface));
// On the window, so a drag that leaves the photos in one quick move still ends.
addEventListener("pointermove", move);
addEventListener("pointerup", release);
addEventListener("pointercancel", release);
row.addEventListener("click", (event) => isEndOfDrag && event.preventDefault(), { capture: true });
row.addEventListener("dragstart", (event) => event.preventDefault());

function fit(): void {
  const isOneRow = row.scrollWidth <= row.clientWidth + 1;
  scrollStep = isOneRow ? 0 : (row.scrollWidth - row.clientWidth) / last;
  sheet.fit();
  if (!glideFrame && !drag) moveTo(Math.round(position));
}

const resized = new ResizeObserver(fit);
resized.observe(canvas);
resized.observe(row);
