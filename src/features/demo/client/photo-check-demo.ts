import { OPENING, decide, sendPhoto, sendStatue, type Step } from "./_photo-check-demo";
import { photoToCheck, type LandingSample } from "../landing-sample";
import { find } from "./dom/find";
import { chosenSample, onKindChange } from "./dom/landing-kind";
import { boxOf, cheer, fly } from "./dom/motion";

const FLIGHT_MS = 700;
const HELD_MS = 520;

const section = find<HTMLElement>(document, "section.photo-check");
const news = find<HTMLElement>(section, ".demo-news");
const waiting = find<HTMLElement>(section, ".check-waiting");
const done = find<HTMLElement>(section, ".check-done");
const screen = find<HTMLElement>(section, ".check-slide");
const held = find(waiting, ".statue");

let check = OPENING;
let sender = "";
let pending: Step | null = null;

function show(step: Step): void {
  check = step.check;
  section.dataset.statue = check.statue;
  section.dataset.onScreen = check.onScreen;
  news.textContent = step.news;
}

// Tapping something else while a photo flies finishes the first step at once.
function settle(): void {
  if (pending) show(pending);
  pending = null;
}

async function land(flight: Promise<void>, step: Step, isCheered: boolean): Promise<void> {
  pending = step;
  await flight;
  if (pending !== step) return;
  settle();
  if (isCheered) cheer(section);
}

function leaveWaiting(step: Step): void {
  section.dataset.statue = step.check.statue;
  done.focus({ preventScroll: true });
}

function justBeforeTheScreen() {
  const { left, top, width, height } = boxOf(screen);
  return { left: left + width * 0.12, top: top + height * 0.3, width: 90, height: 90 };
}

function open(sample: LandingSample): void {
  const { src, guest } = photoToCheck(sample);
  pending = null;
  sender = guest;
  find<HTMLImageElement>(section, ".check-send img").src = `${src}/thumb`;
  find<HTMLImageElement>(section, ".check-slide img").src = `${src}/display`;
  for (const name of section.querySelectorAll(".check-sender")) name.textContent = guest;
  show({ check: OPENING, news: "" });
}

find(section, ".send-photo").addEventListener("click", () => {
  settle();
  const flight = fly(find(section, ".send-photo img"), [{ to: boxOf(screen), ms: FLIGHT_MS }]);
  void land(flight, sendPhoto(check, sender), true);
});

find(section, ".send-statue").addEventListener("click", () => {
  settle();
  const step = sendStatue(sender);
  section.dataset.onScreen = step.check.onScreen;
  const stops = [{ to: justBeforeTheScreen(), ms: HELD_MS, rest: HELD_MS, turn: -4 }, { to: boxOf(held), ms: HELD_MS }];
  void land(fly(find(section, ".send-statue .statue"), stops, "held"), step, false);
});

find(waiting, ".secondary").addEventListener("click", () => {
  settle();
  const step = decide(check, "approved");
  const flight = fly(held, [{ to: boxOf(screen), ms: FLIGHT_MS }]);
  leaveWaiting(step);
  void land(flight, step, true);
});

find(waiting, ".danger").addEventListener("click", () => {
  settle();
  const step = decide(check, "deleted");
  const { left, top } = boxOf(held);
  const flight = fly(held, [{ to: { left: left + 20, top: top + 180, width: 20, height: 20 }, turn: 60, ms: HELD_MS, isGone: true }]);
  leaveWaiting(step);
  void land(flight, step, false);
});

open(chosenSample());
onKindChange(open);
for (const phone of section.querySelectorAll<HTMLElement>("[inert]")) phone.inert = false;
