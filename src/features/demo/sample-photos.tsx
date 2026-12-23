import { BIRTHDAY } from "./drawings/birthday";
import { CONFERENCE } from "./drawings/conference";
import { RACE } from "./drawings/race";
import { SCENES } from "./drawings/scenes";
import { STREET } from "./drawings/street";
import { TRIP } from "./drawings/trip";
import { WEDDING_DAY } from "./drawings/wedding-day";
import { WEDDING_PARTY } from "./drawings/wedding-party";
import { WORK } from "./drawings/work";
import type { Drawing, Drawings } from "./drawings/brush";
import type { SamplePhoto } from "./sample-kinds";

const DRAWINGS: Drawings = { ...WEDDING_DAY, ...WEDDING_PARTY, ...BIRTHDAY, ...RACE, ...CONFERENCE, ...TRIP, ...WORK, ...STREET };

type View = { left: number; top: number; width: number; height: number };

const VIEWS: Record<SamplePhoto["shape"], View> = {
  wide: { left: -233, top: 0, width: 1066, height: 600 },
  landscape: { left: -100, top: 0, width: 800, height: 600 },
  portrait: { left: 0, top: -100, width: 600, height: 800 },
};

const SOFT = `<filter id="soft"><feGaussianBlur stdDeviation="6"/></filter>`;

function drawnSvg({ defs, body }: Drawing, { left, top, width, height }: View): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 1.5}" height="${height * 1.5}" viewBox="${left} ${top} ${width} ${height}"><defs>${defs}${SOFT}</defs>${body}</svg>`;
}

export function samplePhotoSvg({ id, shape }: SamplePhoto): string {
  const draw = DRAWINGS[Number(id.slice(-4))];
  if (!draw) throw new Error(`Nobody has drawn sample photo ${id}`);
  return drawnSvg(draw(), VIEWS[shape]);
}

export function sceneSvg(name: string): string | null {
  const draw = SCENES.get(name);
  if (!draw) return null;
  const { width, height, defs, body } = draw();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMax slice"><defs>${defs}${SOFT}</defs>${body}</svg>`;
}

const MARBLE = "#ece7dd";
const SHADE = "#cdc5b7";
const CREASE = "#a79f90";

function curls(): string {
  const spots = [[560, 150, 17], [568, 124, 18], [590, 108, 19], [616, 108, 19], [636, 124, 18], [643, 150, 17], [603, 126, 22]];
  return spots.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join("");
}

function grapes(x: number, y: number): string {
  const spots = [[-16, 0], [0, 0], [16, 0], [-8, 14], [8, 14], [0, 28]];
  return spots.map(([dx = 0, dy = 0]) => `<circle cx="${x + dx}" cy="${y + dy}" r="10"/>`).join("");
}

const GARDEN = `<rect width="1200" height="900" fill="#f6cf9f"/><circle cx="930" cy="250" r="78" fill="#fff3d1"/>
<path d="M0 470Q150 380 300 450T620 440T930 450T1200 420V900H0Z" fill="#5d8a6c"/>
<path d="M0 610Q170 520 350 600T720 590T1200 570V900H0Z" fill="#3f6b55"/>
<path d="M0 800H1200V900H0Z" fill="#2c4d3e"/>`;

const PLINTH = `<path d="M478 772H722V800H700V900H500V800H478Z" fill="${SHADE}"/><path d="M478 772H722V786H478Z" fill="${MARBLE}"/>`;

const FIGURE = `<g stroke-linecap="round" stroke-linejoin="round" fill="none">
<path d="M520 290Q462 238 452 168" stroke="${SHADE}" stroke-width="42"/>
<path d="M684 296Q738 372 702 452" stroke="${SHADE}" stroke-width="42"/>
<path d="M638 520Q660 590 654 640Q650 690 662 742" stroke="${SHADE}" stroke-width="60"/>
<path d="M566 520Q558 640 564 750" stroke="${MARBLE}" stroke-width="64"/>
</g>
<path d="M534 738Q528 760 504 772H596V738Z" fill="${MARBLE}"/><path d="M632 738V772H722Q700 758 691 738Z" fill="${SHADE}"/>
<path d="M582 205H624V262H582Z" fill="${SHADE}"/>
<path d="M584 250Q520 256 500 292Q512 350 538 400Q546 440 530 500Q530 546 600 552Q670 546 670 500Q654 440 666 400Q694 350 704 292Q686 256 622 250Z" fill="${MARBLE}"/>
<path d="M666 400Q694 350 704 292Q690 264 660 255Q672 330 640 400Q626 460 640 542Q670 530 670 500Q654 440 666 400Z" fill="${SHADE}"/>
<path d="M532 336Q566 358 598 336Q632 358 662 334M600 350V452M572 470Q600 484 628 470" fill="none" stroke="${CREASE}" stroke-width="4" stroke-linecap="round"/>
<circle cx="600" cy="436" r="4" fill="${CREASE}"/>
<ellipse cx="602" cy="168" rx="38" ry="48" fill="${MARBLE}"/><path d="M614 121Q640 132 640 168Q638 206 606 216Q626 170 614 121Z" fill="${SHADE}"/>
<path d="M582 168h10M610 168h10M588 192Q602 202 616 190" fill="none" stroke="${CREASE}" stroke-width="4" stroke-linecap="round"/>
<g fill="${SHADE}">${curls()}</g>
<path d="M420 96H486Q484 138 453 142Q422 138 420 96Z" fill="${MARBLE}"/><path d="M448 140H458V164H448Z" fill="${MARBLE}"/>
<g fill="${MARBLE}" stroke="${CREASE}" stroke-width="2">${grapes(702, 464)}</g>
<path d="M600 496C580 486 560 496 566 516C552 526 566 546 580 542C586 556 600 566 600 572C600 566 614 556 620 542C634 546 648 526 634 516C640 496 620 486 600 496Z" fill="#8fbf6a"/>
<path d="M600 504V562M600 524L582 516M600 524L618 516M600 542L588 536M600 542L612 536" fill="none" stroke="#2c4d3e" stroke-width="3" stroke-linecap="round"/>`;

// Drawn once as a symbol, so each picture of the statue is only a reference to it.
export const STATUE_SYMBOL = `<svg width="0" height="0" aria-hidden="true" style="position: absolute"><symbol id="statue" viewBox="0 0 1200 900">${GARDEN}${PLINTH}${FIGURE}</symbol></svg>`;

export function statue(fit: "cropped" | "whole"): string {
  return `<svg class="statue" viewBox="0 0 1200 900" preserveAspectRatio="xMidYMid ${fit === "cropped" ? "slice" : "meet"}" aria-hidden="true"><use href="#statue"/></svg>`;
}
