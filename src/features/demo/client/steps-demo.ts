import { parseStage, sentNews, type Stage } from "./_steps-demo";
import { frameCount } from "./_hero-demo";
import { photosIn, type LandingSample } from "../landing-sample";
import { find } from "./dom/find";
import { chosenSample, onKindChange } from "./dom/landing-kind";
import { boxOf, fly, isOnScreen } from "./dom/motion";

const FLIGHT_MS = 760;

const section = find<HTMLElement>(document, "section.how");
const phone = find<HTMLElement>(section, ".steps-phone[inert]");
const everyone = find<HTMLElement>(section, ".wall");
const counter = find<HTMLElement>(section, ".wall-number");
const news = find<HTMLElement>(section, ".demo-news");
const another = find<HTMLButtonElement>(section, ".stage-sent button");
const choices = [...section.querySelectorAll<HTMLButtonElement>(".stage-pick button")];

let sample: LandingSample;
let photoCount = 0;

function goTo(stage: Stage): void {
  section.dataset.at = stage;
  const screen = find<HTMLElement>(phone, `[data-stage="${stage}"]`);
  const next = screen.querySelector<HTMLElement>("button:enabled:not([hidden])") ?? screen;
  next.focus({ preventScroll: true });
}

function belowTheScreen() {
  return { left: innerWidth / 2 - 30, top: innerHeight + 60, width: 60, height: 60 };
}

async function send(choice: HTMLButtonElement): Promise<void> {
  const photo = photosIn(sample, "library")[choices.indexOf(choice)];
  if (!photo) return;
  const startedOn = sample;
  const picture = find<HTMLImageElement>(choice, "img");
  const newest = find(everyone, "img");
  const flight = fly(picture, [{ to: isOnScreen(newest) ? boxOf(newest) : belowTheScreen(), ms: FLIGHT_MS }]);
  photoCount += 1;
  const { digits } = frameCount(photoCount);
  const said = sentNews(photoCount);
  choice.disabled = true;
  another.hidden = choices.every((each) => each.disabled || each.hidden);
  goTo("sent");
  await flight;
  if (startedOn !== sample) return;
  const added = new Image();
  added.src = `${photo.src}/thumb`;
  added.alt = "";
  added.className = "added";
  everyone.prepend(added);
  counter.textContent = digits;
  news.textContent = said;
}

function open(chosen: LandingSample): void {
  sample = chosen;
  photoCount = photosIn(sample, "wall").length;
  for (const added of everyone.querySelectorAll(".added")) added.remove();
  for (const choice of choices) choice.disabled = false;
  another.hidden = false;
  news.textContent = "";
  section.dataset.at = "scan";
}

phone.addEventListener("click", (event) => {
  const button = event.target instanceof Element ? event.target.closest("button") : null;
  if (!button) return;
  if (button.dataset.to) goTo(parseStage(button.dataset.to));
  else void send(button);
});

open(chosenSample());
onKindChange(open);
phone.inert = false;
