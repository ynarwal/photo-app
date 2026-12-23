import { AT_REST, TABLE, photoFor, type Formation, type Place } from "../../formations";
import { SETTLE_SECONDS, atRest, isMoving, liftedSize, secondsSince, slide, type Moving, type Point } from "../_hero-demo";
import { find } from "./find";

type Print = { element: HTMLElement; image: HTMLImageElement; src: string; index: number; delay: number; moving: Moving };
export type CarriedPhoto = { moveTo: (point: Point) => void; putDown: () => Place };

const FULL_SIZE = 20;
const OPEN_PLACE: Place = { x: TABLE.width / 2, y: TABLE.height / 2, size: 66, turn: 0, squash: 1 };
const LONGEST_DELAY_SECONDS = 0.32;
const DELAY_EACH_SECONDS = 0.011;
const SWAP_PHOTO_AFTER_SECONDS = 0.09;
const DANCE_SECONDS = 6;
const DANCE_AFTER_FILLING_MS = 420;
const CARRIED_SIZE = 14;
const MOST_TILT = 18;

const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");
const table = find<HTMLElement>(document, ".table");
const gap = find<HTMLButtonElement>(table, "#add");

let formation: Formation;
let prints: Print[] = [];
let filling: Print | null = null;
let opened: Print | null = null;
let gapMoving: Moving;
let pointer: Point | null = null;
let arrangedAt = 0;
let lastFrameAt = 0;
let frame = 0;
let arrangement = 0;

const unit = () => table.clientWidth / TABLE.width;
const without = <T>(list: T[], place: number) => list.filter((_, i) => i !== place);

function paint(element: HTMLElement, { x, y, size, turn, squash }: Place): void {
  const scale = size / FULL_SIZE;
  element.style.transform = `translate(${(x * unit()).toFixed(2)}px, ${(y * unit()).toFixed(2)}px) rotate(${turn.toFixed(2)}deg) scale(${(scale * squash).toFixed(4)}, ${scale.toFixed(4)})`;
}

function adopt(element: HTMLElement, index: number, from: Place): Print {
  const image = find<HTMLImageElement>(element, "img");
  const print: Print = { element, image, src: image.getAttribute("src")?.replace(/\/thumb$/, "") ?? "", index, delay: 0, moving: atRest(from) };
  element.addEventListener("click", () => (opened === print ? closePhoto() : openPhoto(print)));
  return print;
}

function addPrint(index: number, from: Place): Print {
  const element = document.createElement("div");
  const edge = document.createElement("span");
  const image = new Image();
  element.className = "snap";
  image.alt = "";
  edge.append(image);
  element.append(edge);
  paint(element, from);
  gap.before(element);
  return adopt(element, index, from);
}

function show(print: Print, src: string, closeUp = 0): void {
  print.src = src;
  print.image.src = src.startsWith("blob:") ? src : `${src}/thumb`;
  print.element.dataset.closeUp = String(closeUp);
}

function destination(print: Print, seconds: number): Place {
  if (print === opened) return OPEN_PLACE;
  const place = formation.at(print.index, seconds);
  return { ...place, size: liftedSize(place, opened ? null : pointer) };
}

function drawFrame(now: number): void {
  const frameSeconds = secondsSince(lastFrameAt, now);
  const sinceArranged = secondsSince(arrangedAt, now);
  const seconds = REDUCED_MOTION.matches ? AT_REST : Math.max(0, sinceArranged - SETTLE_SECONDS);
  lastFrameAt = now;
  const step = (from: Moving, to: Place) => (REDUCED_MOTION.matches ? atRest(to) : slide(from, to, frameSeconds));
  const everyPrint = filling ? [...prints, filling] : prints;
  for (const print of everyPrint) {
    if (sinceArranged < print.delay) continue;
    print.moving = step(print.moving, destination(print, seconds));
    paint(print.element, print.moving);
  }
  gapMoving = step(gapMoving, formation.at(formation.gap, seconds));
  paint(gap, gapMoving);
  gap.style.setProperty("--level", `${-gapMoving.turn}deg`);
  const isDancing = seconds < DANCE_SECONDS || everyPrint.some((print) => isMoving(print.moving));
  frame = isDancing && !REDUCED_MOTION.matches ? requestAnimationFrame(drawFrame) : 0;
}

function keepMoving(): void {
  if (frame) return;
  lastFrameAt = performance.now();
  frame = requestAnimationFrame(drawFrame);
}

function openPhoto(print: Print): void {
  closePhoto();
  opened = print;
  print.element.classList.add("open");
  if (!print.src.startsWith("blob:")) print.image.src = `${print.src}/display`;
  keepMoving();
}

export function closePhoto(): void {
  if (!opened) return;
  opened.element.classList.remove("open");
  opened = null;
  keepMoving();
}

function emptyGap(): void {
  if (filling?.src.startsWith("blob:")) URL.revokeObjectURL(filling.src);
  filling?.element.remove();
  filling = null;
}

export function arrange(next: Formation, shape: string, photos: string[]): void {
  closePhoto();
  emptyGap();
  gap.hidden = false;
  formation = next;
  table.dataset.shape = shape;
  arrangement += 1;
  const thisArrangement = arrangement;
  const places = without(Array.from({ length: next.count }, (_, i) => i), next.gap);
  for (const extra of prints.splice(places.length)) extra.element.remove();
  while (prints.length < places.length) prints.push(addPrint(0, prints[prints.length % 24]?.moving ?? OPEN_PLACE));
  prints.forEach((print, i) => {
    const index = places[i] ?? 0;
    const { photo, closeUp } = photoFor(index, photos.length);
    print.index = index;
    print.delay = REDUCED_MOTION.matches ? 0 : Math.min(LONGEST_DELAY_SECONDS, i * DELAY_EACH_SECONDS);
    const swap = () => { if (thisArrangement === arrangement) show(print, photos[photo] ?? "", closeUp); };
    if (REDUCED_MOTION.matches) swap();
    else setTimeout(swap, (print.delay + SWAP_PHOTO_AFTER_SECONDS) * 1000);
  });
  arrangedAt = performance.now();
  keepMoving();
}

export function fillGap(src: string, from: Place): void {
  closePhoto();
  emptyGap();
  filling = addPrint(formation.gap, from);
  show(filling, src);
  gap.hidden = true;
  const thisArrangement = arrangement;
  setTimeout(() => {
    if (thisArrangement !== arrangement) return;
    arrangedAt = performance.now() - SETTLE_SECONDS * 1000;
    keepMoving();
  }, DANCE_AFTER_FILLING_MS);
  keepMoving();
}

export function pointOnTable(clientX: number, clientY: number): Point {
  const { left, top } = table.getBoundingClientRect();
  return { x: (clientX - left) / unit(), y: (clientY - top) / unit() };
}

export function placeOf(element: Element): Place {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { ...pointOnTable(left + width / 2, top + height / 2), size: width / unit(), turn: 0, squash: 1 };
}

export function carry(src: string, from: Place): CarriedPhoto {
  const { element, image } = addPrint(0, from);
  let place = from;
  image.src = `${src}/thumb`;
  element.classList.add("carried");
  return {
    moveTo: ({ x, y }) => {
      const tilt = Math.max(-MOST_TILT, Math.min(MOST_TILT, (x - place.x) * 4));
      place = { x, y, size: CARRIED_SIZE, turn: tilt, squash: 1 };
      paint(element, place);
    },
    putDown: () => {
      element.remove();
      return place;
    },
  };
}

// The page arrives with its photos already in place, so the table starts from what is there.
export function startTable(first: Formation): void {
  formation = first;
  const places = without(Array.from({ length: first.count }, (_, i) => i), first.gap);
  const elements = [...table.querySelectorAll<HTMLElement>(".snap")];
  prints = elements.map((element, i) => adopt(element, places[i] ?? 0, first.at(places[i] ?? 0, AT_REST)));
  gapMoving = atRest(first.at(first.gap, AT_REST));
  arrangedAt = performance.now() - (SETTLE_SECONDS + AT_REST) * 1000;
  new ResizeObserver(keepMoving).observe(table);
  table.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    pointer = pointOnTable(event.clientX, event.clientY);
    keepMoving();
  });
  table.addEventListener("pointerleave", () => {
    pointer = null;
    keepMoving();
  });
}
