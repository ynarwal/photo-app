import { describe, expect, it } from "vitest";
import { checkStaleCopy, copyIn, type Files, type Git } from "../scripts/stale-copy";

const OLD_LEAD = "Everyone on the trip adds their photos to one link, full size.";
const NEW_LEAD = "Make a page for your trip and share one link.";

function fakeGit(changed: Files, now: Files, tests: Files, base: string | null = "abc123"): Git {
  return { mergeBase: () => base, changedSourceAt: () => changed, sourceNow: () => now, testsNow: () => tests };
}

const copyAt = (lead: string) => `export const TRIPS = {\n  lead: "${lead}",\n  button: "Save",\n};\n`;
const SPEC = ['test("trips", async ({ page }) => {', `  await expect(page.locator(".lead")).toHaveText("${OLD_LEAD}");`, "});"].join("\n");

describe("finding the copy in a source file", () => {
  it("keeps strings of several words and drops short labels", () => {
    expect(copyIn("src/a.ts", copyAt(OLD_LEAD))).toEqual([OLD_LEAD]);
  });

  it("reads single quotes, escapes and the static parts of template literals", () => {
    const source = ["const a = 'Can friends who can\\'t come add photos?';", "const b = `Up to ${count} guests add photos, and looking is free.`;"].join("\n");
    expect(copyIn("src/a.ts", source)).toEqual(["Can friends who can't come add photos?", "guests add photos, and looking is free."]);
  });

  it("skips comments and regular expressions, and isn't thrown by an apostrophe in JSX text", () => {
    const source = [
      "// A comment with several words in it, \"not copy at all\"",
      "const quote = /['\"]/;",
      "export const View = () => <p>Don't worry, your photos are safe here</p>;",
      'const after = "A string after the stray apostrophe still counts";',
    ].join("\n");
    expect(copyIn("src/view.tsx", source)).toEqual(["A string after the stray apostrophe still counts", "Don't worry, your photos are safe here"]);
  });
});

describe("checking that no test expects copy the branch changed", () => {
  it("fails when a test still has the old words, naming the test line and the source file", () => {
    const verdict = checkStaleCopy(fakeGit({ "src/pages/landing-copy.ts": copyAt(OLD_LEAD) }, { "src/pages/landing-copy.ts": copyAt(NEW_LEAD) }, { "e2e/marketing-pages.spec.ts": SPEC }));
    expect(verdict.exitCode).toBe(1);
    expect(verdict.message).toContain(`e2e/marketing-pages.spec.ts:2 still expects "${OLD_LEAD}", which this branch changed or removed in src/pages/landing-copy.ts.`);
  });

  it("passes when the test was updated to the new words", () => {
    const updated = SPEC.replace(OLD_LEAD, NEW_LEAD);
    const verdict = checkStaleCopy(fakeGit({ "src/pages/landing-copy.ts": copyAt(OLD_LEAD) }, { "src/pages/landing-copy.ts": copyAt(NEW_LEAD) }, { "e2e/marketing-pages.spec.ts": updated }));
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("stale-copy: ok");
  });

  it("passes when the words moved to another file in src/", () => {
    const now = { "src/pages/landing-copy.ts": copyAt(NEW_LEAD), "src/pages/trips.ts": `export const OLD = "${OLD_LEAD}";` };
    const verdict = checkStaleCopy(fakeGit({ "src/pages/landing-copy.ts": copyAt(OLD_LEAD) }, now, { "e2e/marketing-pages.spec.ts": SPEC }));
    expect(verdict.exitCode).toBe(0);
  });

  it("ignores short labels and lines that check the old words are gone", () => {
    const changed = { "src/a.ts": copyAt(OLD_LEAD) };
    const now = { "src/a.ts": copyAt(NEW_LEAD).replace('"Save"', '"Keep"') };
    const tests = { "test/a.test.ts": ['expect(button).toBe("Save");', `expect(html).not.toContain("${OLD_LEAD}");`].join("\n") };
    expect(checkStaleCopy(fakeGit(changed, now, tests)).exitCode).toBe(0);
  });

  it("skips when main isn't available", () => {
    const verdict = checkStaleCopy(fakeGit({}, {}, {}, null));
    expect(verdict).toEqual({ exitCode: 0, message: "stale-copy: skipped, origin/main isn't available." });
  });
});
