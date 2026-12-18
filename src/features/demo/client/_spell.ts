import { TABLE, type Formation } from "../formations";

export const LONGEST_SPELLING = 18;

const ROWS_OF_DOTS = 7;
const LINE_HEIGHT = 9;
const SPACE_WIDTH = 3;
const SHORTEST_LINE = 6;
const MOST_LINES = 3;
const LARGEST_PITCH = 11;

// Seven rows of dots, top to bottom.
const LETTERS: Record<string, string> = {
  A: "01110 10001 10001 11111 10001 10001 10001", B: "11110 10001 10001 11110 10001 10001 11110", C: "01111 10000 10000 10000 10000 10000 01111",
  D: "11110 10001 10001 10001 10001 10001 11110", E: "11111 10000 10000 11110 10000 10000 11111", F: "11111 10000 10000 11110 10000 10000 10000",
  G: "01111 10000 10000 10011 10001 10001 01111", H: "10001 10001 10001 11111 10001 10001 10001", I: "111 010 010 010 010 010 111",
  J: "00111 00010 00010 00010 00010 10010 01100", K: "10001 10010 10100 11000 10100 10010 10001", L: "10000 10000 10000 10000 10000 10000 11111",
  M: "10001 11011 10101 10101 10001 10001 10001", N: "10001 11001 10101 10011 10001 10001 10001", O: "01110 10001 10001 10001 10001 10001 01110",
  P: "11110 10001 10001 11110 10000 10000 10000", Q: "01110 10001 10001 10001 10101 10010 01101", R: "11110 10001 10001 11110 10100 10010 10001",
  S: "01111 10000 10000 01110 00001 00001 11110", T: "11111 00100 00100 00100 00100 00100 00100", U: "10001 10001 10001 10001 10001 10001 01110",
  V: "10001 10001 10001 10001 10001 01010 00100", W: "10001 10001 10001 10101 10101 11011 10001", X: "10001 10001 01010 00100 01010 10001 10001",
  Y: "10001 10001 01010 00100 00100 00100 00100", Z: "11111 00001 00010 00100 01000 10000 11111",
  0: "01110 10001 10001 10001 10001 10001 01110", 1: "010 110 010 010 010 010 111", 2: "01110 10001 00001 00110 01000 10000 11111",
  3: "11110 00001 00001 01110 00001 00001 11110", 4: "10010 10010 10010 11111 00010 00010 00010", 5: "11111 10000 11110 00001 00001 10001 01110",
  6: "01110 10000 10000 11110 10001 10001 01110", 7: "11111 00001 00010 00100 00100 00100 00100", 8: "01110 10001 10001 01110 10001 10001 01110",
  9: "01110 10001 10001 01111 00001 00001 01110", "&": "01100 10010 10100 01000 10101 10010 01101", "!": "1 1 1 1 1 0 1", "’": "1 1 0 0 0 0 0",
  "-": "000 000 000 111 000 000 000",
};

type Dot = { column: number; row: number };
type Line = { dots: Dot[]; width: number };

function splitLines(words: string[]): string[] {
  const longest = Math.max(SHORTEST_LINE, ...words.map((word) => word.length));
  return words.reduce<string[]>((lines, word) => {
    const last = lines.at(-1);
    const fits = last !== undefined && last.length + 1 + word.length <= longest;
    return fits ? [...lines.slice(0, -1), `${last} ${word}`] : [...lines, word];
  }, []).slice(0, MOST_LINES);
}

function drawLine(text: string): Line {
  const dots: Dot[] = [];
  let column = 0;
  for (const letter of text) {
    const rows = LETTERS[letter]?.split(" ");
    if (!rows) {
      column += SPACE_WIDTH;
      continue;
    }
    for (const [row, bits] of rows.entries()) {
      for (const [x, bit] of [...bits].entries()) if (bit === "1") dots.push({ column: column + x, row });
    }
    column += (rows[0]?.length ?? 0) + 1;
  }
  return { dots, width: column - 1 };
}

// The photos spell what was typed. Writing with none of these letters has no spelling.
export function spell(typed: string): Formation | null {
  const text = typed.normalize("NFD").replace(/\p{M}/gu, "").replaceAll("'", "’").toUpperCase();
  const words = text.slice(0, LONGEST_SPELLING).replace(/[^A-Z0-9&!’\- ]/g, "").split(" ").filter((word) => /[A-Z0-9]/.test(word));
  const lines = splitLines(words).map(drawLine);
  if (lines.length === 0) return null;
  const pitch = Math.min(
    (TABLE.width - 4) / Math.max(...lines.map(({ width }) => width)),
    (TABLE.height - 8) / (lines.length * LINE_HEIGHT - (LINE_HEIGHT - ROWS_OF_DOTS)),
    LARGEST_PITCH,
  );
  const height = (lines.length - 1) * LINE_HEIGHT + ROWS_OF_DOTS - 1;
  const top = TABLE.height / 2 - (height * pitch) / 2;
  const places = lines.flatMap(({ dots, width }, line) =>
    dots.map(({ column, row }) => ({ x: TABLE.width / 2 + (column - (width - 1) / 2) * pitch, y: top + (line * LINE_HEIGHT + row) * pitch })),
  );
  return {
    count: places.length,
    gap: places.length - 1,
    at: (index, seconds) => {
      const { x, y } = places[index] ?? { x: TABLE.width / 2, y: TABLE.height / 2 };
      const ripple = Math.max(0, Math.sin(seconds * 6 - x * 0.09)) * Math.exp(-seconds / 1.2) * 2.4;
      return { x, y: y - ripple, size: pitch * 0.94, turn: 0, squash: 1 };
    },
  };
}
