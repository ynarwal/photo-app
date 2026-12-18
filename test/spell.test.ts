import { describe, expect, it } from "vitest";
import { TABLE } from "../src/features/demo/formations";
import { LONGEST_SPELLING, spell } from "../src/features/demo/client/_spell";

function places(text: string) {
  const spelling = spell(text)!;
  return Array.from({ length: spelling.count }, (_, index) => spelling.at(index, 60));
}

const rowsOf = (text: string) => new Set(places(text).map(({ y }) => y.toFixed(2))).size;

describe("photos that spell what the visitor types", () => {
  it("draws a letter from dots, seven rows high", () => {
    expect(spell("I")!.count).toBe(11);
    expect(spell("T")!.count).toBe(11);
    expect(rowsOf("T")).toBe(7);
    expect(new Set(places("I").map(({ x }) => x.toFixed(2))).size).toBe(3);
  });

  it("puts each word on its own line unless two fit together", () => {
    expect(rowsOf("Summer fair")).toBe(14);
    expect(rowsOf("My gig")).toBe(7);
    expect(rowsOf("Diwali at ours")).toBe(21);
  });

  it("reads capitals, small letters and accents the same, and keeps curly apostrophes", () => {
    expect(places("été")).toEqual(places("ETE"));
    expect(places("Sam's")).toEqual(places("SAM’S"));
    expect(places("N Y E!")).not.toEqual(places("N Y E"));
  });

  it("stays on the table whatever is typed, with photos that don't overlap", () => {
    for (const text of ["I", "NYE", "Summer fair", "WWWWWWWWWWWWWWWWWW", "a b c d e f g h i", "Nana’s 90th & more", "x".repeat(60)]) {
      const all = places(text);
      const { size } = all[0]!;
      for (const { x, y } of all) expect(x - size / 2 >= 0 && x + size / 2 <= TABLE.width && y - size / 2 >= 0 && y + size / 2 <= TABLE.height, `${text}: ${x}, ${y}`).toBe(true);
      expect(new Set(all.map(({ x, y }) => `${x.toFixed(3)},${y.toFixed(3)}`)).size, text).toBe(all.length);
      expect(all.length, text).toBeLessThan(400);
    }
    expect(spell("x".repeat(60))!.count).toBe(spell("x".repeat(LONGEST_SPELLING))!.count);
  });

  it("leaves the last dot for the visitor's own photo", () => {
    const spelling = spell("NYE")!;
    expect(spelling.gap).toBe(spelling.count - 1);
  });

  it("has no spelling for nothing, or for writing it has no letters for", () => {
    for (const text of ["", "   ", "&!", "生日", "دیوالی", "🎉"]) expect(spell(text), text).toBeNull();
  });
});
