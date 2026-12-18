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

function dot(mark: string, row: number, column: number): string {
  const at = `cx="${left + column * SPACING}" cy="${top + row * SPACING}"`;
  if (mark === "o") return `<circle ${at} r="${PERSON_RADIUS}"/>`;
  if (mark === "@") return `<circle ${at} r="${LENS_RADIUS}" fill="#ffba00"/>`;
  return "";
}

const dots = CROWD.flatMap((line, row) => [...line].map((mark, column) => dot(mark, row, column))).join("");

// Square and opaque, with every dot inside the middle 80%, because each phone cuts its own shape out of it.
export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}"><rect width="${SIZE}" height="${SIZE}" fill="#0f0f0f"/><g fill="#f8f8f8">${dots}</g></svg>`;
