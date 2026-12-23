import { openingShow, sendToScreen, type Show } from "./_big-screen";
import { frameCount } from "./_hero-demo";
import { dealToScreen, type LandingSample } from "../landing-sample";
import { find } from "./dom/find";
import { chosenSample, onKindChange } from "./dom/landing-kind";
import { boxOf, cheer, fly, isOnScreen } from "./dom/motion";

const FLIGHT_MS = 700;

const section = find<HTMLElement>(document, "section.screen-show");
const frame = find<HTMLElement>(section, ".slide-frame");
const slides = find<HTMLElement>(section, ".slides");
const glow = find<HTMLElement>(section, ".glow");
const credit = find<HTMLElement>(section, ".slide-credit");
const counter = find<HTMLElement>(section, ".slide-count");
const sender = find<HTMLElement>(section, ".sender");
const news = find<HTMLElement>(section, ".demo-news");
const choices = [...sender.querySelectorAll<HTMLButtonElement>(".sender-photos button")];

let deal: ReturnType<typeof dealToScreen>;
let show: Show;
let latest = 0;

function arrive(place: HTMLElement, photo: string, size: "thumb" | "display"): void {
  const image = new Image();
  image.alt = "";
  image.src = `${photo}/${size}`;
  image.className = "arriving";
  if (size === "display") image.style.backgroundImage = `url("${photo}/thumb")`;
  while (place.childElementCount > 1) place.firstElementChild?.remove();
  place.append(image);
}

function describe(): void {
  const { digits, label } = frameCount(show.photoCount);
  credit.textContent = show.onScreen.guest;
  counter.textContent = digits;
  counter.setAttribute("aria-label", label);
}

function mark(chosen: number): void {
  choices.forEach((choice, i) => choice.setAttribute("aria-current", String(i === chosen)));
}

async function send(place: number): Promise<void> {
  const photo = deal.toSend[place];
  const choice = choices[place];
  if (!photo || !choice) return;
  latest += 1;
  const sending = latest;
  mark(place);
  if (isOnScreen(frame)) await fly(find(choice, "img"), [{ to: boxOf(frame), ms: FLIGHT_MS }]);
  if (sending !== latest) return;
  const result = sendToScreen(show, photo);
  show = result.show;
  arrive(slides, photo.src, "display");
  arrive(glow, photo.src, "thumb");
  news.textContent = result.news;
  describe();
  cheer(section);
}

function open(sample: LandingSample): void {
  latest += 1;
  deal = dealToScreen(sample);
  show = openingShow(deal.toSend, deal.photoCount);
  arrive(slides, show.onScreen.src, "display");
  arrive(glow, show.onScreen.src, "thumb");
  slides.firstElementChild?.remove();
  glow.firstElementChild?.remove();
  news.textContent = "";
  mark(0);
  describe();
}

open(chosenSample());
onKindChange(open);
choices.forEach((choice, place) => choice.addEventListener("click", () => void send(place)));
sender.inert = false;
