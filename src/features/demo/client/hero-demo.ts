import { FIRST_PHOTO_AFTER_MS, arrivalNews, arrivalSteps, frameCount, type Moment, type Sender } from "./_hero-demo";

const FIRST_TOUCHES = ["pointerdown", "click", "keydown", "wheel", "touchstart", "scroll"] as const;
const IS_STACKED = matchMedia("(max-width: 719px)");
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");

function find<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`The hero demo is missing ${selector}`);
  return element;
}

const pair = find<HTMLElement>(document, ".pair");
const front = find<HTMLElement>(pair, ".device.phone");
const back = find<HTMLElement>(pair, ".device.back");
const add = find<HTMLButtonElement>(front, "#add");
const hint = find<HTMLElement>(front, ".tap-hint");
const picker = find<HTMLElement>(front, ".picker");
const scrim = find<HTMLElement>(front, ".picker-scrim");
const own = find<HTMLButtonElement>(picker, ".own");
const ownFile = find<HTMLInputElement>(picker, "input");
const ownNote = find<HTMLElement>(picker, ".own-note");
const news = find<HTMLElement>(document, "#hero-news");
const sampleChoices = [...picker.querySelectorAll<HTMLButtonElement>("button[data-src]")];

let returning = 0;

function place(phone: HTMLElement, src: string): number {
  const figure = document.createElement("figure");
  figure.className = "arrived";
  const photo = new Image();
  photo.src = src;
  photo.alt = "";
  figure.append(photo);
  const grid = find(phone, ".photos");
  grid.prepend(figure);
  const counter = find(phone, ".counter");
  const { digits, label } = frameCount(grid.childElementCount);
  counter.textContent = digits;
  counter.setAttribute("aria-label", label);
  return grid.childElementCount;
}

function showFront(): void {
  clearTimeout(returning);
  delete pair.dataset.showing;
}

function send(src: string, sender: Sender, isOwnPhoto = false): void {
  clearTimeout(returning);
  const play: Record<Moment, () => void> = {
    "front-arrives": () => place(front, src),
    "front-steps-aside": () => { pair.dataset.showing = "back"; },
    "back-arrives": () => {
      const photos = place(back, src);
      if (sender === "visitor") news.textContent = arrivalNews(photos, isOwnPhoto);
    },
    "front-returns": showFront,
  };
  for (const { moment, afterMs } of arrivalSteps(sender, IS_STACKED.matches)) {
    const timer = setTimeout(play[moment], afterMs);
    if (moment === "front-returns") returning = timer;
  }
}

function openPicker(): void {
  showFront();
  hint.hidden = true;
  picker.inert = false;
  front.dataset.picking = "";
  add.setAttribute("aria-expanded", "true");
  (sampleChoices.find((choice) => !choice.disabled) ?? own).focus({ preventScroll: true });
}

function closePicker(): void {
  add.focus({ preventScroll: true });
  picker.inert = true;
  delete front.dataset.picking;
  add.setAttribute("aria-expanded", "false");
}

async function sendOwnPhoto(file: File): Promise<void> {
  const src = URL.createObjectURL(file);
  const photo = new Image();
  photo.src = src;
  const canShow = await photo.decode().then(() => true, () => false);
  if (!canShow) {
    URL.revokeObjectURL(src);
    ownNote.textContent = "This browser can’t show that photo. Try another one.";
    return;
  }
  ownNote.textContent = "It stays on your device.";
  closePicker();
  send(src, "visitor", true);
}

add.addEventListener("click", openPicker);
scrim.addEventListener("click", closePicker);
find(picker, ".picker-close").addEventListener("click", closePicker);
picker.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closePicker();
});
for (const choice of sampleChoices) {
  choice.addEventListener("click", () => {
    closePicker();
    choice.disabled = true;
    send(choice.dataset.src ?? "", "visitor");
  });
}
own.addEventListener("click", () => ownFile.click());
ownFile.addEventListener("change", () => {
  const file = ownFile.files?.[0];
  ownFile.value = "";
  if (file) void sendOwnPhoto(file);
});
front.addEventListener("pointerdown", showFront);
front.addEventListener("keydown", showFront);
hint.hidden = false;

if (!REDUCED_MOTION.matches) {
  const firstTouch = new AbortController();
  const arrival = setTimeout(() => {
    firstTouch.abort();
    send(pair.dataset.next ?? "", "nobody");
  }, FIRST_PHOTO_AFTER_MS);
  for (const touch of FIRST_TOUCHES) {
    addEventListener(touch, () => {
      clearTimeout(arrival);
      firstTouch.abort();
    }, { signal: firstTouch.signal, passive: true, capture: true });
  }
}
