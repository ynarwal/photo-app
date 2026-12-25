import { describe, expect, it } from "vitest";
import { afterShareFailed, heldFor, shareLabel } from "../src/features/event-page/client/_share-selection";

const named = (name: string) => Object.assign(new Error("refused"), { name });

describe("sharing several selected photos", () => {
  it("asks for a new tap when the browser refuses the share sheet because the tap got old", () => {
    expect(afterShareFailed(named("NotAllowedError"))).toBe("needs-new-tap");
  });

  it("says nothing when the guest closed the share sheet", () => {
    expect(afterShareFailed(named("AbortError"))).toBe("closed-by-guest");
  });

  it("counts anything else as a failure", () => {
    expect(afterShareFailed(new Error("fetch failed"))).toBe("failed");
    expect(afterShareFailed(named("DataError"))).toBe("failed");
    expect(afterShareFailed("offline")).toBe("failed");
  });

  it("keeps the fetched files while the same photos stay selected, in any order", () => {
    const held = { ids: ["a", "b"], files: ["a.jpg", "b.jpg"] };
    expect(heldFor(held, ["b", "a"])).toBe(held);
  });

  it("drops the fetched files once the selection changes", () => {
    const held = { ids: ["a", "b"], files: ["a.jpg", "b.jpg"] };
    expect(heldFor(held, ["a"])).toBeNull();
    expect(heldFor(held, ["a", "c"])).toBeNull();
    expect(heldFor(held, ["a", "b", "c"])).toBeNull();
    expect(heldFor(held, [])).toBeNull();
    expect(heldFor(null, ["a"])).toBeNull();
  });

  it("names the photos on the button when they are ready to share with one tap", () => {
    expect(shareLabel(null)).toBe("Share");
    expect(shareLabel({ ids: ["a"], files: ["a.jpg"] })).toBe("Share 1 photo");
    expect(shareLabel({ ids: ["a", "b", "c"], files: ["a.jpg", "b.jpg", "c.jpg"] })).toBe("Share 3 photos");
  });
});
