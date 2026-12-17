import { describe, expect, it } from "vitest";
import BUILDER from "../.github/workflows/builder.yml?raw";
import SKILL from "../.claude/skills/impeccable/SKILL.md?raw";
import LAUNCHER from "../.claude/skills/impeccable/scripts/impeccable?raw";

describe("the impeccable design skill", () => {
  it("is in the repo where the builder is told to run it", () => {
    expect(BUILDER).toContain("`.claude/skills/impeccable/scripts/impeccable`");
    expect(SKILL).toMatch(/^---\nname: impeccable\n/);
    expect(LAUNCHER.length).toBeGreaterThan(0);
  });
});
