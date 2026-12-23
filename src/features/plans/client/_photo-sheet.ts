import { clamp, easeOut, mix } from "./_price-sizes";

const TRAY_PADDING = 12;
const EACH_ROW_SHIFTS_BY = 4;
const PHOTO_STRIDE = 7;
const SMALLEST_GAP = 1;
const WIDEST_GAP = 6;
const GAP_SHARE = 0.06;

export type Tray = { width: number; height: number };
export type Layout = { columns: number; side: number; left: number; top: number };
export type Spot = { photo: number; x: number; y: number; side: number; shown: number };

// The biggest square photos that all fit in the tray.
export function layoutFor(count: number, { width, height }: Tray): Layout {
  const roomAcross = Math.max(0, width - TRAY_PADDING * 2);
  const roomDown = Math.max(0, height - TRAY_PADDING * 2);
  const choices = Array.from({ length: count }, (_, i) => {
    const columns = i + 1;
    const rows = Math.ceil(count / columns);
    const side = Math.min(roomAcross / columns, roomDown / rows);
    return { columns, side, left: (width - columns * side) / 2, top: (height - rows * side) / 2 };
  });
  return choices.reduce((best, choice) => (choice.side > best.side ? choice : best));
}

export function gapFor(side: number): number {
  return clamp(side * GAP_SHARE, SMALLEST_GAP, WIDEST_GAP);
}

// Which sample a guest's photo repeats, mixed so the repeats don't line up in columns.
export function sampleFor(guest: number, samples: number): number {
  return (guest * PHOTO_STRIDE + Math.floor(guest / samples) * EACH_ROW_SHIFTS_BY) % samples;
}

function spotIn({ columns, side, left, top }: Layout, guest: number): { x: number; y: number; side: number } {
  return { x: left + (guest % columns) * side, y: top + Math.floor(guest / columns) * side, side };
}

function smooth(share: number): number {
  return share * share * (3 - 2 * share);
}

export type SheetSize = { guests: number; layout: Layout };

// Between two sizes, the photos already there move and shrink while the new ones pop in, one after another.
export function photosAt(position: number, sizes: SheetSize[], samples: number): Spot[] {
  const from = sizes[Math.floor(position)];
  const to = sizes[Math.ceil(position)];
  if (!from || !to) return [];
  const share = position - Math.floor(position);
  return Array.from({ length: to.guests }, (_, guest) => {
    const photo = sampleFor(guest, samples);
    const end = spotIn(to.layout, guest);
    if (guest < from.guests) {
      const start = spotIn(from.layout, guest);
      const own = smooth(clamp(share * 1.25 - (guest / from.guests) * 0.25, 0, 1));
      return { photo, x: mix(start.x, end.x, own), y: mix(start.y, end.y, own), side: mix(start.side, end.side, own), shown: 1 };
    }
    const turn = (guest - from.guests) / (to.guests - from.guests);
    const shown = easeOut(clamp((share - 0.25 - turn * 0.5) / 0.25, 0, 1));
    const inset = (end.side * (1 - shown)) / 2;
    return { photo, x: end.x + inset, y: end.y + inset, side: end.side * shown, shown };
  });
}
