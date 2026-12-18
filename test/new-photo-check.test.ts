import { describe, expect, it } from "vitest";
import { checkAfter, dayDividers, type Listing, NO_CHECKS_YET, photosPerDay, shouldRescheduleOnTap, takeListing } from "../src/features/event-page/client/_new-photo-check";

const photo = (id: string, name = "Ana", album = "") => ({ id, name, album });

function listing(overrides: Partial<Listing>): Listing {
  return { photos: [], after: "p1", isFirstListing: false, seenIds: new Set(), isWholeEventShown: true, by: "", ...overrides };
}

describe("checkAfter", () => {
  it("starts the first check after the newest photo the grid shows", () => {
    expect(checkAfter(NO_CHECKS_YET, "p5")).toBe("p5");
  });

  it("starts later checks after the newest photo a check listed", () => {
    const { state } = takeListing(NO_CHECKS_YET, listing({ photos: [photo("p6"), photo("p7")], after: "p5", isFirstListing: true }));
    expect(checkAfter(state, "p5")).toBe("p7");
  });

  it("keeps the last listed photo when a check finds nothing", () => {
    const first = takeListing(NO_CHECKS_YET, listing({ photos: [photo("p6")], isFirstListing: true })).state;
    const second = takeListing(first, listing({ photos: [], after: "p6" })).state;
    expect(checkAfter(second, "p5")).toBe("p6");
  });
});

describe("takeListing", () => {
  it("treats only the check that started before any came back as the first listing", () => {
    const first = takeListing(NO_CHECKS_YET, listing({ photos: [photo("p6")], isFirstListing: true }));
    expect(first.state.hasChecked).toBe(true);
    const second = takeListing(first.state, listing({ photos: [photo("p6"), photo("p7")] }));
    expect(second.fresh).toEqual([photo("p7")]);
    expect(second.state.waiting).toEqual([photo("p6"), photo("p7")]);
  });

  it("replaces the waiting photos on the first listing", () => {
    const stale = { ...NO_CHECKS_YET, waiting: [photo("p2")] };
    const { state } = takeListing(stale, listing({ photos: [photo("p2"), photo("p3")], isFirstListing: true }));
    expect(state.waiting).toEqual([photo("p2"), photo("p3")]);
  });

  it("skips photos the page has shown and photos by other guests when filtered", () => {
    const { fresh } = takeListing(NO_CHECKS_YET, listing({ photos: [photo("p1"), photo("p2", "Bo"), photo("p3")], seenIds: new Set(["p1"]), by: "Ana" }));
    expect(fresh).toEqual([photo("p3")]);
  });

  it("finds nothing new in a full first listing of a partly loaded grid", () => {
    const partly = listing({ photos: [photo("p1"), photo("p2")], after: "", isFirstListing: true, isWholeEventShown: false });
    expect(takeListing(NO_CHECKS_YET, partly).fresh).toEqual([]);
    expect(takeListing(NO_CHECKS_YET, { ...partly, isWholeEventShown: true }).fresh).toEqual([photo("p1"), photo("p2")]);
    expect(takeListing(NO_CHECKS_YET, { ...partly, after: "p0" }).fresh).toEqual([photo("p1"), photo("p2")]);
  });

  it("counts empty checks and resets the count when a photo arrives", () => {
    let state = NO_CHECKS_YET;
    for (let i = 0; i < 3; i++) state = takeListing(state, listing({})).state;
    expect(state.emptyChecks).toBe(3);
    state = takeListing(state, listing({ photos: [photo("p9")] })).state;
    expect(state.emptyChecks).toBe(0);
  });
});

describe("shouldRescheduleOnTap", () => {
  it("leaves the next check alone at full speed, so taps never put it off", () => {
    expect([0, 1, 2, 3].map(shouldRescheduleOnTap)).toEqual([false, false, false, false]);
  });

  it("brings a slowed check forward", () => {
    expect([4, 5, 50].map(shouldRescheduleOnTap)).toEqual([true, true, true]);
  });
});

describe("dayDividers", () => {
  it("puts a label before the first photo of each day when the photos span days", () => {
    expect(dayDividers("newest", ["MON 1 JUN", "MON 1 JUN", "SUN 31 MAY"])).toEqual(["MON 1 JUN", "", "SUN 31 MAY"]);
    expect(dayDividers("oldest", ["SUN 31 MAY", "MON 1 JUN"])).toEqual(["SUN 31 MAY", "MON 1 JUN"]);
  });

  it("labels a day again when a camera time breaks the upload order", () => {
    expect(dayDividers("newest", ["MON 1 JUN", "SUN 31 MAY", "MON 1 JUN"])).toEqual(["MON 1 JUN", "SUN 31 MAY", "MON 1 JUN"]);
  });

  it("shows no labels for a single day or an order not by time", () => {
    expect(dayDividers("newest", ["MON 1 JUN", "MON 1 JUN"])).toEqual(["", ""]);
    expect(dayDividers("liked", ["MON 1 JUN", "SUN 31 MAY"])).toEqual(["", ""]);
    expect(dayDividers("newest", [])).toEqual([]);
  });
});

describe("photosPerDay", () => {
  it("counts every photo of a day, even when the day is split in two", () => {
    expect([...photosPerDay(["MON 1 JUN", "SUN 31 MAY", "MON 1 JUN"])]).toEqual([["MON 1 JUN", 2], ["SUN 31 MAY", 1]]);
    expect(photosPerDay([]).size).toBe(0);
  });
});
