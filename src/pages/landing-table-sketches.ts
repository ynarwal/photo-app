import { SAMPLE_KINDS, SWAGS, routeLine, type SampleKind } from "../features/demo";

const oval = (radius: number) => `<path d="M37 ${50 + radius}h36a${radius} ${radius} 0 0 0 0 ${-2 * radius}h-36a${radius} ${radius} 0 0 0 0 ${2 * radius}z"/>`;
const finishLine = Array.from({ length: 8 }, (_, i) => `M${61.6 + (i % 2) * 1.75} ${77 + i * 1.75}h1.75v1.75h-1.75z`).join("");
const strings = SWAGS.map(({ top, sag }) => `M2 ${top - 1}Q55 ${top + 2 * sag - 1} 108 ${top - 1}`).join("");

// The thin lines under the photos, on the same 110 by 100 table. One shows at a time.
const SKETCHES: Record<SampleKind, string> = {
  wedding: `<circle cx="37" cy="50" r="20"/><circle cx="73" cy="50" r="20"/><circle cx="37" cy="50" r="34"/><circle cx="73" cy="50" r="34"/>`,
  birthday: `<path d="M41 41v15M55 37v19M69 41v15M1 92h108"/>`,
  race: `${oval(27)}${oval(41)}<path fill="currentColor" stroke="none" d="${finishLine}"/>`,
  conference: `<path d="M33 4h44v22H33zM47 12h16M50 18h10M22 33h66l5 5H17z"/>`,
  trip: `<path stroke-dasharray="1.4 1.8" d="${routeLine()}"/><path d="M0 30C16 22 22 38 36 33S60 46 74 38 96 44 110 34M0 70C18 62 30 76 48 69S80 78 110 66"/>`,
  work: `<path d="M55 0v20M14 22 4 12M96 22l10-10M11 84 2 91M99 84l9 7M8 52H0M102 52h8"/><circle cx="55" cy="58" r="38"/>`,
  street: `<path d="${strings}M2 6v92M108 6v92"/>`,
};

export const TABLE_SKETCHES = `<svg class="sketches" viewBox="0 0 110 100" aria-hidden="true">${SAMPLE_KINDS.map((kind) => `<g class="sketch-${kind}">${SKETCHES[kind]}</g>`).join("")}</svg>`;
