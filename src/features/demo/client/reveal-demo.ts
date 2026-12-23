import { clockTime, guestView, revealNews, type Party } from "./_reveal-demo";
import { skyAt, type Place } from "../evening-sky";
import type { LandingSample } from "../landing-sample";
import { find } from "./dom/find";
import { chosenSample, onKindChange } from "./dom/landing-kind";
import { boxOf, fly, isOnScreen } from "./dom/motion";

const FLIGHT_MS = 620;
const LATER_EACH_MS = 45;

const section = find<HTMLElement>(document, "section.reveal");
const clock = find<HTMLInputElement>(section, "input[type=range]");
const others = [...section.querySelectorAll<HTMLElement>("[data-added-at]")];
const pile = find<HTMLElement>(section, ".pile");
const prints = [...pile.querySelectorAll<HTMLElement>(".photo-back")];

const revealAt = Number(clock.dataset.revealAt);
const ownPhotos = section.querySelectorAll(".photos figure").length - others.length;

let party: Party;

function light(minutes: number): void {
  const { gold, dark, lit, sun, moon } = skyAt(minutes);
  const strengths = { gold, dark, stars: dark, lit };
  for (const [layer, opacity] of Object.entries(strengths)) find(section, `.sky-${layer}`).setAttribute("opacity", String(opacity));
  const place = (body: string, { x, y }: Place) => {
    const drawn = find(section, `.sky-${body}`);
    drawn.setAttribute("x", `${x}%`);
    drawn.setAttribute("y", `${y}%`);
  };
  place("sun", sun);
  place("moon", moon);
}

// The grid slides up into the notice's place, so each print flies to where its photo will end up.
function turnOver(): void {
  const slidesUp = boxOf(find(section, ".photos")).top - boxOf(find(section, ".notice")).top;
  const phone = boxOf(find(section, ".frame"));
  prints.forEach((print, i) => {
    const tile = others[i];
    if (!tile || !print.classList.contains("in")) return;
    const box = boxOf(tile);
    const to = { ...box, top: box.top - slidesUp };
    const isInPhone = to.top + to.height / 2 < phone.top + phone.height;
    if (isInPhone && isOnScreen(tile)) void fly(find(print, "svg"), [{ to, ms: FLIGHT_MS + i * LATER_EACH_MS, isGone: true }]);
  });
}

function show(): void {
  const view = guestView(clock.valueAsNumber, party, new Date());
  const wasRevealed = "revealed" in section.dataset;
  light(clock.valueAsNumber);
  find(section, ".clock-time").textContent = view.clock;
  find(section, ".clock-day").textContent = view.partOfDay;
  find(section, ".counter").textContent = String(view.count).padStart(3, "0");
  find(pile, "p").textContent = view.pile;
  clock.setAttribute("aria-valuetext", `${view.clock}, ${view.partOfDay.toLowerCase()}`);
  if (!view.isRevealed) {
    find(section, ".notice-lead").textContent = view.lead;
    find(section, ".notice-detail").textContent = view.detail;
  }
  if (view.isRevealed && !wasRevealed) turnOver();
  prints.forEach((print, i) => print.classList.toggle("in", i < view.faceDown));
  if (view.isRevealed === wasRevealed) return;
  section.toggleAttribute("data-revealed", view.isRevealed);
  find(section, ".demo-news").textContent = revealNews(view);
}

function invite({ photos }: LandingSample): void {
  const othersAddedAt = others.map((photo) => Number(photo.dataset.addedAt)).slice(0, photos.length - ownPhotos);
  party = { revealAt, ownPhotos, othersAddedAt };
  pile.style.setProperty("--prints", String(othersAddedAt.length));
  show();
}

find(section, ".clock-reveal").textContent = clockTime(revealAt, new Date());
clock.addEventListener("input", show);
invite(chosenSample());
onKindChange(invite);
