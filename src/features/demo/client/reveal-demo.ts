import { clockTime, guestView, revealNews, type Party } from "./_reveal-demo";
import type { LandingSample } from "../landing-sample";
import { find } from "./dom/find";
import { chosenSample, onKindChange } from "./dom/landing-kind";

const section = find<HTMLElement>(document, "section.reveal");
const clock = find<HTMLInputElement>(section, "input[type=range]");
const others = [...section.querySelectorAll<HTMLElement>("[data-added-at]")];

const revealAt = Number(clock.dataset.revealAt);
const ownPhotos = section.querySelectorAll(".photos figure").length - others.length;

let party: Party;

function show(): void {
  const view = guestView(clock.valueAsNumber, party, new Date());
  const wasRevealed = "revealed" in section.dataset;
  find(section, ".clock-time").textContent = view.clock;
  find(section, ".clock-day").textContent = view.partOfDay;
  find(section, ".counter").textContent = String(view.count).padStart(3, "0");
  clock.setAttribute("aria-valuetext", `${view.clock}, ${view.partOfDay.toLowerCase()}`);
  if (!view.isRevealed) {
    find(section, ".notice-lead").textContent = view.lead;
    find(section, ".notice-detail").textContent = view.detail;
  }
  if (view.isRevealed === wasRevealed) return;
  section.toggleAttribute("data-revealed", view.isRevealed);
  find(section, ".demo-news").textContent = revealNews(view);
}

function invite({ photos }: LandingSample): void {
  const othersAddedAt = others.map((photo) => Number(photo.dataset.addedAt)).slice(0, photos.length - ownPhotos);
  party = { revealAt, ownPhotos, othersAddedAt };
  show();
}

find(section, ".clock-reveal").textContent = clockTime(revealAt, new Date());
clock.addEventListener("input", show);
invite(chosenSample());
onKindChange(invite);
