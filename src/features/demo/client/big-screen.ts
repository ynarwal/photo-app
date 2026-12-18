import { openingShow, sendToScreen, type Show } from "./_big-screen";
import { frameCount } from "./_hero-demo";
import { dealToScreen, type LandingSample } from "../landing-sample";
import { find } from "./dom/find";
import { chosenSample, onKindChange } from "./dom/landing-kind";

const section = find<HTMLElement>(document, "section.screen-show");
const slides = find<HTMLElement>(section, ".slides");
const counter = find<HTMLElement>(section, ".slide-count");
const sender = find<HTMLElement>(section, ".sender");
const news = find<HTMLElement>(section, ".demo-news");
const choices = [...sender.querySelectorAll<HTMLButtonElement>(".sender-photos button")];

let deal: ReturnType<typeof dealToScreen>;
let show: Show;

function slide(photo: string): HTMLImageElement {
  const image = new Image();
  image.alt = "";
  image.src = `${photo}/display`;
  image.style.backgroundImage = `url("${photo}/thumb")`;
  return image;
}

function describe(): void {
  const { digits, label } = frameCount(show.photoCount);
  counter.textContent = digits;
  counter.setAttribute("aria-label", label);
  choices.forEach((choice, i) => choice.setAttribute("aria-current", String(deal.toSend[i] === show.onScreen)));
}

function send(photo: string): void {
  const result = sendToScreen(show, photo, deal.sender);
  show = result.show;
  const arriving = slide(photo);
  arriving.className = "arriving";
  while (slides.childElementCount > 1) slides.firstElementChild?.remove();
  slides.append(arriving);
  news.textContent = result.news;
  describe();
}

function open(sample: LandingSample): void {
  deal = dealToScreen(sample);
  show = openingShow(deal.toSend, deal.photoCount);
  slides.replaceChildren(slide(show.onScreen));
  choices.forEach((choice, i) => { find<HTMLImageElement>(choice, "img").src = `${deal.toSend[i]}/thumb`; });
  news.textContent = "";
  describe();
}

open(chosenSample());
onKindChange(open);
choices.forEach((choice, i) => {
  choice.addEventListener("click", () => {
    const photo = deal.toSend[i];
    if (photo) send(photo);
  });
});
sender.inert = false;
