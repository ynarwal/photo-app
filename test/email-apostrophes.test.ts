import { expect, it } from "vitest";
import FLAG_EMAIL from "../src/features/ai-check/flag-email.ts?raw";
import LIMITS from "../src/features/plans/limits.ts?raw";

it("writes the apostrophes in email text curly", () => {
  for (const [path, source] of [["limits.ts", LIMITS], ["flag-email.ts", FLAG_EMAIL]] as const) {
    const strings = source.match(/"[^"\n]*"|`[^`\n]*`/g) ?? [];
    const straight = strings.filter((text) => /\w'\w/.test(text));
    expect(straight, path).toEqual([]);
  }
});
