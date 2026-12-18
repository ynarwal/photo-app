import { keepEventName } from "../../../client/dom/event-name-draft";
import { drawQr, find, followScene } from "./dom/follow-scene";
import { tentName, tentNews } from "./_table-tent";

const NEWS_AFTER_MS = 700;

const section = find<HTMLElement>(document, "section.print");
const tent = find<HTMLElement>(section, ".tent");
const heading = find<HTMLElement>(tent, "h3");
const label = find<HTMLElement>(section, ".tent-field");
const field = find<HTMLInputElement>(label, "input");
const create = find<HTMLAnchorElement>(section, ".tent-create");
const news = find<HTMLElement>(section, ".tent-news");

let announcing = 0;

function showName(): string {
  const { name, isLong } = tentName(field.value, field.placeholder, Number(tent.dataset.longAfter));
  heading.textContent = name;
  heading.classList.toggle("long", isLong);
  return name;
}

followScene(section, (scene) => {
  field.placeholder = scene.name;
  find(tent, ".tent-when").textContent = scene.date;
  drawQr(find<SVGElement>(tent, ".tent-qr svg"), scene.qr);
  showName();
});

field.addEventListener("input", () => {
  const name = showName();
  clearTimeout(announcing);
  announcing = setTimeout(() => { news.textContent = tentNews(name); }, NEWS_AFTER_MS);
});
field.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.isComposing) create.focus();
});
create.addEventListener("click", () => keepEventName(field));
label.hidden = false;
