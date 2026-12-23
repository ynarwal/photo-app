import { accessNews, parseWay } from "./_access-demo";
import { find } from "./dom/find";
import { isStill } from "./dom/motion";

const ARRIVAL_MS = 2400;
const TURNED_AWAY_MS = 3600;
const STEP_MS = 170;
const STEPS = 12;
const SEEN_ENOUGH = 0.6;

const section = find<HTMLElement>(document, ".access");
const news = find<HTMLElement>(section, ".demo-news");
const scene = find<SVGElement>(section, ".door-scene");

let running: Animation[] = [];

function move(selector: string, frames: Keyframe[], ms: number): void {
  running.push(find(scene, selector).animate(frames, { duration: ms, easing: "ease-in-out", fill: "backwards" }));
}

// The guest stops at the closed doors, they open and the guest walks in. The stranger walks up and is turned away.
function playArrivals(): void {
  for (const animation of running) animation.cancel();
  running = [];
  if (isStill()) return;
  move(".door-guest", [{ transform: "translateX(-240px)" }, { transform: "translateX(-158px)", offset: 0.3 }, { transform: "translateX(-158px)", offset: 0.48 }, { transform: "none", offset: 0.82 }, { transform: "none" }], ARRIVAL_MS);
  const shut = { transform: "scaleX(1)" };
  const open = { transform: "scaleX(0.12)" };
  for (const side of [".door-left", ".door-right"]) move(side, [shut, { ...shut, offset: 0.36 }, { ...open, offset: 0.52 }, open], ARRIVAL_MS);
  const bumped = "translateX(-24px) rotate(3deg)";
  const atTheDoor = "translateX(-34px)";
  move(".door-stranger", [{ transform: "translateX(70px)" }, { transform: "translateX(70px)", offset: 0.5 }, { transform: atTheDoor, offset: 0.68 }, { transform: bumped, offset: 0.72 }, { transform: atTheDoor, offset: 0.76 }, { transform: bumped, offset: 0.8 }, { transform: "none" }], TURNED_AWAY_MS);
  for (const legs of scene.querySelectorAll(".legs")) running.push(legs.animate([{ transform: "rotate(-5deg)" }, { transform: "rotate(5deg)" }], { duration: STEP_MS, iterations: STEPS, direction: "alternate" }));
}

find<HTMLElement>(section, ".ways").addEventListener("change", (event) => {
  if (!(event.target instanceof HTMLInputElement)) return;
  news.textContent = accessNews(parseWay(event.target.value));
  playArrivals();
});

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    playArrivals();
  }, { threshold: SEEN_ENOUGH });
  observer.observe(scene);
}
