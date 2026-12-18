import { openingShow, sendToScreen, type Show } from "./_big-screen";
import { frameCount } from "./_hero-demo";
import type { SampleScene } from "../scene-types";
import { drawQr, find, followScene } from "./dom/follow-scene";

const section = find<HTMLElement>(document, "section.screen-show");
const slides = find<HTMLElement>(section, ".slides");
const credit = find<HTMLElement>(section, ".slide-credit");
const counter = find<HTMLElement>(section, ".slide-count");
const sender = find<HTMLElement>(section, ".sender");
const news = find<HTMLElement>(section, ".screen-news");
const choices = [...sender.querySelectorAll<HTMLButtonElement>(".sender-photos button")];

let scene: SampleScene;
let show: Show;

function slide(photo: string): HTMLImageElement {
  const image = new Image();
  image.alt = "";
  image.src = `${scene.photos}/${photo}/display`;
  image.style.backgroundImage = `url("${scene.photos}/${photo}/thumb")`;
  return image;
}

function describe(): void {
  const { digits, label } = frameCount(show.photoCount);
  counter.textContent = digits;
  counter.setAttribute("aria-label", label);
  choices.forEach((choice, i) => choice.setAttribute("aria-current", String(scene.toSend[i] === show.onScreen)));
}

function send(photo: string): void {
  const result = sendToScreen(show, photo, scene.sender);
  show = result.show;
  const arriving = slide(photo);
  arriving.className = "arriving";
  while (slides.childElementCount > 1) slides.firstElementChild?.remove();
  slides.append(arriving);
  news.textContent = result.news;
  describe();
}

followScene(section, (next) => {
  scene = next;
  show = openingShow(next.toSend, next.photoCount);
  slides.replaceChildren(slide(show.onScreen));
  find<HTMLAnchorElement>(section, ".slide-frame").href = next.page;
  find(section, ".slide-corner b").textContent = next.name;
  drawQr(find<SVGElement>(section, ".slide-qr svg"), next.qr);
  credit.textContent = next.sender;
  find(sender, ".sender-name").textContent = `${next.sender}’s phone`;
  choices.forEach((choice, i) => find<HTMLImageElement>(choice, "img").setAttribute("src", `${next.photos}/${next.toSend[i]}/thumb`));
  news.textContent = "";
  describe();
});

choices.forEach((choice, i) => {
  choice.addEventListener("click", () => {
    const photo = scene.toSend[i];
    if (photo) send(photo);
  });
});
sender.inert = false;
