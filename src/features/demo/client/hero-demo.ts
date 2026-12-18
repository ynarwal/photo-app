import { FIRST_PHOTO_AFTER_MS, arrivalNews, arrivalSteps, frameCount, type Moment, type Sender } from "./_hero-demo";
import { dealPhotos, type LandingSample } from "../landing-sample";
import { chooseKind, chosenSample, onKindChange, otherSamples } from "./dom/landing-kind";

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
const switcher = find<HTMLElement>(document, ".hero-tabs");
const sampleChoices = [...picker.querySelectorAll<HTMLButtonElement>("button[data-src]")];

let running: number[] = [];
let returning = 0;
let latestSwitch = 0;

function tile(src: string, className: string): HTMLElement {
  const figure = document.createElement("figure");
  figure.className = className;
  const photo = new Image();
  photo.src = src;
  photo.alt = "";
  figure.append(photo);
  return figure;
}

function countPhotos(phone: HTMLElement): number {
  const photos = find(phone, ".photos").childElementCount;
  const counter = find(phone, ".counter");
  const { digits, label } = frameCount(photos);
  counter.textContent = digits;
  counter.setAttribute("aria-label", label);
  return photos;
}

function place(phone: HTMLElement, src: string): number {
  find(phone, ".photos").prepend(tile(src, "arrived"));
  return countPhotos(phone);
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
    running.push(timer);
    if (moment === "front-returns") returning = timer;
  }
}

function dress(phone: HTMLElement, sample: LandingSample): void {
  find(phone, ".top > :first-child").textContent = sample.name;
  find(phone, ".dateline").textContent = sample.date;
  find(phone, ".hello").textContent = sample.note;
  phone.querySelectorAll(".challenges b").forEach((prompt, i) => { prompt.textContent = sample.challenges[i] ?? ""; });
  const tiles = dealPhotos(sample.photos).shown.map(({ src }, i) => {
    const dealt = tile(`${src}/thumb`, "dealt");
    dealt.style.setProperty("--i", String(i));
    return dealt;
  });
  find(phone, ".photos").replaceChildren(...tiles);
  countPhotos(phone);
}

function showSample(sample: LandingSample): void {
  dress(front, sample);
  dress(back, sample);
  const owner = `${sample.photos[0]?.guest}’s phone`;
  front.setAttribute("aria-label", owner);
  find(pair, ".owner").textContent = owner;
  dealPhotos(sample.photos).toSend.forEach(({ src }, i) => {
    const choice = sampleChoices[i];
    if (!choice) return;
    choice.disabled = false;
    choice.dataset.src = `${src}/thumb`;
    find<HTMLImageElement>(choice, "img").src = `${src}/thumb`;
  });
}

// Only the two phones are in the transition, so the rest of the page keeps moving and stays usable.
function changeOver(sample: LandingSample): void {
  running.forEach(clearTimeout);
  running = [];
  showFront();
  hidePicker();
  const canTransition = "startViewTransition" in document && !REDUCED_MOTION.matches;
  if (!canTransition) return showSample(sample);
  latestSwitch += 1;
  const thisSwitch = latestSwitch;
  document.documentElement.dataset.switching = "";
  const transition = document.startViewTransition(() => showSample(sample));
  transition.ready.catch(() => {});
  void transition.finished.finally(() => {
    if (thisSwitch === latestSwitch) delete document.documentElement.dataset.switching;
  });
}

function followKind(sample: LandingSample): void {
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href^="/demo"]')) link.href = sample.demo;
  const code = new Image();
  code.src = sample.qr;
  code.alt = "";
  find(document, ".scan-qr").replaceChildren(code);
}

function fetchOtherPhotos(): void {
  for (const { photos } of otherSamples()) {
    const { toSend, shown } = dealPhotos(photos);
    for (const { src } of [...shown, ...toSend]) new Image().src = `${src}/thumb`;
  }
}

function sendChoice(choice: HTMLButtonElement, sender: Sender): void {
  choice.disabled = true;
  send(choice.dataset.src ?? "", sender);
}

function openPicker(): void {
  showFront();
  hint.hidden = true;
  picker.inert = false;
  front.dataset.picking = "";
  add.setAttribute("aria-expanded", "true");
  (sampleChoices.find((choice) => !choice.disabled) ?? own).focus({ preventScroll: true });
}

function hidePicker(): void {
  picker.inert = true;
  delete front.dataset.picking;
  add.setAttribute("aria-expanded", "false");
}

function closePicker(): void {
  add.focus({ preventScroll: true });
  hidePicker();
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
    sendChoice(choice, "visitor");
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

const firstReach = new AbortController();
for (const reach of ["pointerenter", "touchstart", "focusin"]) {
  switcher.addEventListener(reach, () => {
    firstReach.abort();
    fetchOtherPhotos();
  }, { signal: firstReach.signal, passive: true });
}
switcher.addEventListener("change", () => chooseKind(find<HTMLInputElement>(switcher, "input:checked").value));
onKindChange((sample) => {
  changeOver(sample);
  followKind(sample);
  news.textContent = `Both phones now show ${sample.name}.`;
});
chooseKind(find<HTMLInputElement>(switcher, "input:checked").value);
if (chosenSample().kind !== "wedding") followKind(chosenSample());

if (!REDUCED_MOTION.matches) {
  const firstTouch = new AbortController();
  const arrival = setTimeout(() => {
    firstTouch.abort();
    const choice = sampleChoices.at(-1);
    if (choice) sendChoice(choice, "nobody");
  }, FIRST_PHOTO_AFTER_MS);
  for (const touch of FIRST_TOUCHES) {
    addEventListener(touch, () => {
      clearTimeout(arrival);
      firstTouch.abort();
    }, { signal: firstTouch.signal, passive: true, capture: true });
  }
}
