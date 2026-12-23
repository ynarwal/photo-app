// The app icon: a crowd seen from above, standing in the shape of a camera. Each "o" is a person and "@" is the lens.
const CROWD = `
..ooo..
ooooooo
oo...oo
oo.@.oo
oo...oo
ooooooo
`.trim().split("\n");
const SIZE = 512;
const COLUMNS = 7;
const SPACING = 47;
const PERSON_RADIUS = 20;
const LENS_RADIUS = 59;

const left = (SIZE - SPACING * (COLUMNS - 1)) / 2;
const top = (SIZE - SPACING * (CROWD.length - 1)) / 2;

export type CrowdDot = { x: number; y: number; r: number; isLens: boolean };

function dot(mark: string, row: number, column: number): CrowdDot[] {
  const at = { x: left + column * SPACING, y: top + row * SPACING };
  if (mark === "o") return [{ ...at, r: PERSON_RADIUS, isLens: false }];
  if (mark === "@") return [{ ...at, r: LENS_RADIUS, isLens: true }];
  return [];
}

export const CROWD_DOTS = CROWD.flatMap((line, row) => [...line].flatMap((mark, column) => dot(mark, row, column)));

const dots = CROWD_DOTS.map(({ x, y, r, isLens }) => `<circle cx="${x}" cy="${y}" r="${r}"${isLens ? ' fill="#ffba00"' : ""}/>`).join("");

// Square and opaque, with every dot inside the middle 80%, because each phone cuts its own shape out of it.
export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}"><rect width="${SIZE}" height="${SIZE}" fill="#0f0f0f"/><g fill="#f8f8f8">${dots}</g></svg>`;
