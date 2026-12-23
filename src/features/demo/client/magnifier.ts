import { lensOver, nudged, placeOf, pointAt, type Point, type Size } from "./_magnifier";
import type { LandingSample } from "../landing-sample";
import { find } from "./dom/find";
import { chosenSample, onKindChange } from "./dom/landing-kind";

const ZOOM = 5;

const glass = find<HTMLElement>(document, "section.originals .glass");
const picture = find<HTMLImageElement>(glass, ".glass-photo");
const lens = find<HTMLElement>(glass, ".lens");
const closer = find<HTMLImageElement>(lens, "img");

let { closeUp } = chosenSample();
let at: Point | null = null;

function show(): void {
  const frame: Size = glass.getBoundingClientRect();
  const photo = { width: picture.naturalWidth, height: picture.naturalHeight };
  if (!photo.width || !frame.width) return;
  at ??= placeOf(closeUp.at, frame, photo);
  const { left, top, width, height, photoLeft, photoTop } = lensOver(at, { frame, photo, focus: closeUp.at, lens: lens.offsetWidth, zoom: ZOOM });
  lens.style.transform = `translate(${left}px, ${top}px)`;
  closer.style.width = `${width}px`;
  closer.style.height = `${height}px`;
  closer.style.transform = `translate(${photoLeft}px, ${photoTop}px)`;
}

function look(event: PointerEvent): void {
  const frame = glass.getBoundingClientRect();
  at = pointAt(event.clientX - frame.left, event.clientY - frame.top, frame);
  show();
}

function open(sample: LandingSample): void {
  closeUp = sample.closeUp;
  at = null;
  picture.alt = closeUp.alt;
  picture.style.objectPosition = closeUp.at.map((share) => `${share * 100}%`).join(" ");
  glass.setAttribute("aria-label", `${closeUp.alt} Use the arrow keys to look closer.`);
  closer.src = picture.src;
  show();
}

glass.tabIndex = 0;
glass.setAttribute("role", "application");
glass.addEventListener("pointermove", look);
glass.addEventListener("pointerdown", look);
glass.addEventListener("keydown", (event) => {
  const next = at && nudged(at, event.key);
  if (!next) return;
  event.preventDefault();
  at = next;
  show();
});
picture.addEventListener("load", show);
new ResizeObserver(show).observe(glass);
open(chosenSample());
onKindChange(open);
