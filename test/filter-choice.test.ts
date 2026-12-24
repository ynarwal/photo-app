import { describe, expect, it } from "vitest";
import { changedChoices } from "../src/features/event-page/client/_filter-choice";

describe("what the filter sheet changes when it closes", () => {
  const shown = { sort: "newest", by: "" };

  it("changes nothing when the choices are the ones on the page", () => {
    expect(changedChoices(shown, { sort: "newest", by: "" })).toBeNull();
  });

  it("asks only for what is different", () => {
    expect(changedChoices(shown, { sort: "liked", by: "" })).toEqual({ sort: "liked" });
    expect(changedChoices(shown, { sort: "oldest", by: "Ana" })).toEqual({ sort: "oldest", by: "Ana" });
    expect(changedChoices({ sort: "newest", by: "Ana" }, { sort: "newest", by: "" })).toEqual({ by: "" });
  });

  it("changes nothing for a group with nothing checked", () => {
    expect(changedChoices({ sort: "newest", by: "Ana" }, { sort: "newest", by: null })).toBeNull();
    expect(changedChoices(shown, { sort: null, by: null })).toBeNull();
  });
});
