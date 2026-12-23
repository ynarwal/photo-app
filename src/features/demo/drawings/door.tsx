import { box, circle, line, repeat, shape } from "./brush";
import { HAIRS, SKINS } from "./people";

const GROUND = 392;
const ARCH = `M218 ${GROUND}V190a102 102 0 0 1 204 0v202Z`;
const BULB_DROPS = [0, 24, 18, 0];

function visitor(who: "guest" | "stranger", x: number, coat: string, skin: string, hair: string): string {
  const legs = `<g class="legs" stroke="#1d1a2a" stroke-width="17" stroke-linecap="round"><path d="M-11 -62L-13 -6M11 -62L13 -6"/></g>`;
  const face = circle(0, -164, 25, skin) + shape("M-27 -164q-2 -30 27 -30t27 30q-24 -14 -54 0Z", hair) + circle(-8, -162, 2.6, "#2a1b14") + circle(8, -162, 2.6, "#2a1b14") + line("M-7 -151q7 7 14 0", "#2a1b14", 2.6);
  return `<g transform="translate(${x} ${GROUND})"><g class="door-${who}"><ellipse cy="2" rx="40" ry="7" fill="#000" opacity="0.28"/>${legs}${shape("M-32 -58q-4 -78 32 -80t32 80q-32 14 -64 0Z", coat)}${face}</g></g>`;
}

function panel(x: number, handle: number, side: "left" | "right"): string {
  return `<g class="door-${side}">${box(x, 84, 104, 312, "#8a4b3a")}${box(x + 16, 150, 72, 96, "#743c2e", 4)}${box(x + 16, 266, 72, 104, "#743c2e", 4)}${circle(handle, 262, 6, "#e8cd8d")}</g>`;
}

function partyInside(): string {
  const people = shape("M212 392v-84q0 -36 38 -38t38 38v84ZM360 392v-92q0 -38 38 -40t38 40v92Z", "#c9694a") + circle(250, 246, 20, "#c9694a") + circle(398, 236, 20, "#c9694a");
  const confetti = [[240, 130, 30], [300, 116, 70], [370, 150, -20], [340, 190, 12]].map(([x, y, turn]) => `<rect x="${x}" y="${y}" width="9" height="6" transform="rotate(${turn} ${x} ${y})"/>`).join("");
  return `${box(210, 80, 220, 320, "url(#door-light)")}<g opacity="0.55">${people}</g><g fill="#fff" opacity="0.8">${confetti}</g>`;
}

// Drawn in the page, not as a picture file, so the page's script can open the doors and move the two people.
export function doorScene(): string {
  const defs = `<linearGradient id="door-night" x2="0" y2="1"><stop stop-color="#232a56"/><stop offset="1" stop-color="#4b3b6d"/></linearGradient><linearGradient id="door-light" x2="0" y2="1"><stop stop-color="#ffdf9a"/><stop offset="1" stop-color="#ffa95e"/></linearGradient><radialGradient id="door-bulb"><stop stop-color="#ffc86b" stop-opacity="0.9"/><stop offset="1" stop-color="#ffc86b" stop-opacity="0"/></radialGradient><clipPath id="door-arch"><path d="${ARCH}"/></clipPath><pattern id="door-bricks" width="74" height="68" patternUnits="userSpaceOnUse"><path d="M0 0h68v28h-68ZM-37 34h68v28h-68ZM37 34h68v28h-68Z" fill="#fff"/></pattern>`;
  const bulbs = repeat(13, (i) => {
    const [x, y] = [20 + i * 50, 44 + (BULB_DROPS[i % BULB_DROPS.length] ?? 0)];
    return circle(x, y, 13, "url(#door-bulb)") + circle(x, y, 4, "#fff4d2");
  });
  const doors = `<g clip-path="url(#door-arch)">${panel(216, 306, "left")}${panel(320, 334, "right")}</g>`;
  return `<svg class="door-scene" viewBox="0 0 640 420" aria-hidden="true"><defs>${defs}</defs>${box(0, 0, 640, 420, "url(#door-night)")}<rect width="640" height="420" fill="url(#door-bricks)" opacity="0.07"/>${box(0, GROUND, 640, 28, "#1b1833")}<path d="M218 392h204l90 28H128Z" fill="#ffc36b" opacity="0.55"/><g clip-path="url(#door-arch)">${partyInside()}</g>${visitor("guest", 320, "#c9455a", SKINS[0], HAIRS[0])}${doors}${line(`M218 ${GROUND}V190a102 102 0 0 1 204 0v202`, "#e9d5bd", 14)}${line("M0 40Q80 84 160 50T340 46T500 52T650 44", "#11132e", 3)}${bulbs}${visitor("stranger", 520, "#5d6b86", SKINS[1], HAIRS[1])}</svg>`;
}
