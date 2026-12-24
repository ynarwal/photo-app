import { describe, expect, it } from "vitest";
import CI from "../.github/workflows/ci.yml?raw";
import { parsePart, specsIn } from "../scripts/e2e-part";

const SPECS = Object.keys(import.meta.glob("../e2e/**/*.spec.ts", { query: "?raw" })).map((path) => path.replace("../", ""));
const PARTS = Array.from({ length: 10 }, (_, index) => specsIn({ number: index + 1, of: 10 }, SPECS));

describe("splitting the end-to-end specs between the runners", () => {
  it("runs every spec on exactly one runner", () => {
    expect(SPECS.length).toBeGreaterThan(200);
    expect(PARTS.flat().sort()).toEqual([...SPECS].sort());
  });

  it("gives the runners as many specs as each other, to within one", () => {
    const sizes = PARTS.map((part) => part.length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
  });

  it("spreads the slow specs that sit together in the alphabet", () => {
    const iphoneSpecs = PARTS.map((part) => part.filter((spec) => spec.startsWith("e2e/phone-iphone")).length);
    const evenShare = Math.ceil(iphoneSpecs.reduce((sum, count) => sum + count, 0) / PARTS.length);
    expect(Math.max(...iphoneSpecs)).toBeLessThanOrEqual(evenShare);
  });

  it("reads which part to run, and stops on anything else", () => {
    expect(parsePart("--shard=3/10")).toEqual({ number: 3, of: 10 });
    for (const arg of [undefined, "3/10", "--shard=0/10", "--shard=11/10", "--shard=/10"]) expect(() => parsePart(arg)).toThrow("--shard=<part>/<parts>");
  });

  it("is what CI runs", () => {
    expect(CI).toContain("run: node scripts/e2e-part.ts --shard=${{ matrix.shard }}/10 --retries=1");
  });
});
