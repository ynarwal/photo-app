import { SAMPLE_KINDS, routeLine, type SampleKind } from "../features/demo";

// The thin lines under the photos, on the same 110 by 100 table. One shows at a time.
const SKETCHES: Record<SampleKind, string> = {
  wedding: `<circle cx="37" cy="50" r="20"/><circle cx="73" cy="50" r="20"/><circle cx="37" cy="50" r="34"/><circle cx="73" cy="50" r="34"/>`,
  birthday: `<path d="M41 41v15M55 37v19M69 41v15M1 92h108"/>`,
  trip: `<path stroke-dasharray="1.4 1.8" d="${routeLine()}"/><path d="M0 30C16 22 22 38 36 33S60 46 74 38 96 44 110 34M0 70C18 62 30 76 48 69S80 78 110 66"/>`,
  work: `<path d="M55 0v20M14 22 4 12M96 22l10-10M11 84 2 91M99 84l9 7M8 52H0M102 52h8"/><circle cx="55" cy="58" r="38"/>`,
};

export const TABLE_SKETCHES = `<svg class="sketches" viewBox="0 0 110 100" aria-hidden="true">${SAMPLE_KINDS.map((kind) => `<g class="sketch-${kind}">${SKETCHES[kind]}</g>`).join("")}</svg>`;
