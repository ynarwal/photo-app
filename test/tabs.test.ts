import { describe, expect, it } from "vitest";
import { tabKey, tabTapMeans } from "../src/features/event-page/client/_tabs";

describe("tabKey", () => {
  it("tells all photos, the guest's own and an album apart", () => {
    expect(tabKey("", false)).toBe("");
    expect(tabKey("", true)).toBe("mine");
    expect(tabKey("7", true)).toBe("7");
  });
});

describe("tabTapMeans", () => {
  it("opens a tab when nothing is loading", () => {
    expect(tabTapMeans("starred", { shown: "", loading: null })).toBe("open");
  });

  it("lets a second tap on the same tab wait for the first, instead of starting again", () => {
    expect(tabTapMeans("mine", { shown: "", loading: "mine" })).toBe("keep-loading");
  });

  it("goes back to the tab still on screen without loading it again", () => {
    expect(tabTapMeans("", { shown: "", loading: "mine" })).toBe("stop-loading");
  });

  it("opens a third tab instead of the one loading", () => {
    expect(tabTapMeans("7", { shown: "", loading: "mine" })).toBe("open");
  });

  it("keeps a new sort order loading when the tab it is for is tapped", () => {
    expect(tabTapMeans("", { shown: "", loading: "" })).toBe("keep-loading");
  });
});
