import { OPENING, decide, sendPhoto, sendStatue, type Step } from "./_photo-check-demo";
import { photoToCheck, type LandingSample } from "../landing-sample";
import { find } from "./dom/find";
import { chosenSample, onKindChange } from "./dom/landing-kind";

const section = find<HTMLElement>(document, "section.photo-check");
const news = find<HTMLElement>(section, ".demo-news");
const waiting = find<HTMLElement>(section, ".check-waiting");
const done = find<HTMLElement>(section, ".check-done");

let check = OPENING;
let sender = "";

function show(step: Step): void {
  check = step.check;
  section.dataset.statue = check.statue;
  section.dataset.onScreen = check.onScreen;
  news.textContent = step.news;
}

function open(sample: LandingSample): void {
  const { src, guest } = photoToCheck(sample);
  sender = guest;
  find<HTMLImageElement>(section, ".check-send img").src = `${src}/thumb`;
  find<HTMLImageElement>(section, ".check-slide img").src = `${src}/display`;
  for (const name of section.querySelectorAll(".check-sender")) name.textContent = guest;
  show({ check: OPENING, news: "" });
}

find(section, ".send-photo").addEventListener("click", () => show(sendPhoto(check, sender)));
find(section, ".send-statue").addEventListener("click", () => show(sendStatue(sender)));
find(waiting, ".secondary").addEventListener("click", () => {
  show(decide(check, "approved"));
  done.focus({ preventScroll: true });
});
find(waiting, ".danger").addEventListener("click", () => {
  show(decide(check, "deleted"));
  done.focus({ preventScroll: true });
});

open(chosenSample());
onKindChange(open);
for (const phone of section.querySelectorAll<HTMLElement>("[inert]")) phone.inert = false;
