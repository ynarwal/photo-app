import { circle, repeat } from "./brush";
import { skyAt, type Place } from "../evening-sky";

const BULBS = 18;
const BULB_DROPS = [14, 28, 34, 28];
const HILLS_HEIGHT = 170;

const bulbPlace = (i: number) => ({ x: `${(i * 100) / (BULBS - 1)}%`, y: BULB_DROPS[i % BULB_DROPS.length] ?? 14 });

function wash(name: string, opacity: number, ...colors: [at: number, color: string][]): string {
  const stops = colors.map(([at, color]) => `<stop offset="${at}" stop-color="${color}"/>`).join("");
  return `<linearGradient id="sky-${name}" x2="0" y2="1">${stops}</linearGradient><rect class="sky-${name}" width="100%" height="100%" fill="url(#sky-${name})" opacity="${opacity}"/>`;
}

function inTheSky(name: string, { x, y }: Place, inside: string): string {
  return `<svg class="sky-${name}" x="${x}%" y="${y}%" width="1" height="1" overflow="visible">${inside}</svg>`;
}

function halo(id: string, color: string, opacity: number): string {
  return `<radialGradient id="${id}"><stop offset="0.3" stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
}

// Percentages keep the sun, the moon and the bulbs round at any size, so the drawing has no viewBox.
export function eveningSky(minutes: number): string {
  const { gold, dark, lit, sun, moon } = skyAt(minutes);
  const defs = `<defs>${halo("sun-halo", "#ffdc8c", 0.75)}${halo("moon-halo", "#c8d2ff", 0.4)}${halo("bulb-halo", "#ffc86b", 0.9)}<pattern id="sky-specks" width="97" height="83" patternUnits="userSpaceOnUse">${circle(20, 30, 1.3, "#fff")}${circle(70, 62, 1, "#cfd8ff")}${circle(52, 11, 0.8, "#cfd8ff")}</pattern><pattern id="photo-back" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0h12v12H0Z" fill="#f6f2ea"/><path d="M0 0h6v12H0Z" fill="#ece7dd"/></pattern><linearGradient id="sky-fade" x2="0" y2="1"><stop offset="0.3" stop-color="#fff"/><stop offset="0.75" stop-color="#000"/></linearGradient><mask id="sky-mask"><rect width="100%" height="100%" fill="url(#sky-fade)"/></mask></defs>`;
  const stars = `<g class="sky-stars" opacity="${dark}"><rect width="100%" height="100%" fill="url(#sky-specks)" mask="url(#sky-mask)"/></g>`;
  const wire = repeat(BULBS - 1, (i) => `<line x1="${bulbPlace(i).x}" y1="${bulbPlace(i).y}" x2="${bulbPlace(i + 1).x}" y2="${bulbPlace(i + 1).y}"/>`);
  const bulbs = (radius: number, fill: string) => repeat(BULBS, (i) => `<circle cx="${bulbPlace(i).x}" cy="${bulbPlace(i).y + 4}" r="${radius}" fill="${fill}"/>`);
  const hills = `<svg y="100%" width="100%" height="${HILLS_HEIGHT}" viewBox="0 160 1200 160" preserveAspectRatio="none" overflow="visible" fill="#35513f"><path d="M0 90Q220 10 520 70T1200 40V160H0Z" opacity="0.4"/><path d="M0 130Q300 60 640 116T1200 96V160H0Z" opacity="0.75"/></svg>`;
  return `<svg class="sky" width="100%" height="100%" aria-hidden="true">${defs}${wash("day", 1, [0, "#8fd0ee"], [1, "#e6f5fb"])}${wash("gold", gold, [0, "#6f5a9c"], [0.55, "#f0836b"], [1, "#ffd08a"])}${wash("dark", dark, [0, "#0d1233"], [0.7, "#2b2b63"], [1, "#59407a"])}${stars}${inTheSky("sun", sun, circle(0, 0, 100, "url(#sun-halo)") + circle(0, 0, 38, "#fff3cf"))}${inTheSky("moon", moon, circle(0, 0, 70, "url(#moon-halo)") + circle(0, 0, 27, "#f4f4ff") + circle(-9, -11, 6, "#d9dcf0") + circle(7, 6, 9, "#d9dcf0"))}${hills}<g stroke="#2b2645" stroke-width="2">${wire}</g>${bulbs(5, "#55506a")}<g class="sky-lit" opacity="${lit}">${bulbs(17, "url(#bulb-halo)")}${bulbs(5, "#ffe2a4")}</g></svg>`;
}

// Its pattern is in the sky drawn on the same page.
export function photoBack(): string {
  return `<svg viewBox="0 0 92 104" aria-hidden="true"><path d="M0 0h92v104H0Z" fill="#fdfdfd"/><path d="M5 5h82v94H5Z" fill="url(#photo-back)"/></svg>`;
}
