import { describe, expect, it } from "vitest";
import { checkAfter, dayDividers, type Listing, NO_CHECKS_YET, photosPerDay, shouldRescheduleOnTap, takeListing } from "../src/features/event-page/client/_new-photo-check";

const photo = (id: string, name = "Ana", album = "") => ({ id, name, album });

function listing(overrides: Partial<Listing>): Listing {
  return { photos: [], after: "p1", isStartDeleted: false, isFirstListing: false, seenIds: new Set(), ownUploads: new Set(), isWholeEventShown: true, by: "", ...overrides };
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

  describe("when the photo the check started from was deleted, so every photo came back", () => {
    const everyPhoto = Array.from({ length: 300 }, (_, i) => photo(`p${i + 1}`));
    const firstPage = new Set(everyPhoto.slice(-120).map((p) => p.id));
    const partlyLoaded = listing({ after: "p301", isStartDeleted: true, seenIds: firstPage, isWholeEventShown: false });
    const beforeDelete = takeListing(NO_CHECKS_YET, listing({ photos: [photo("p301")], after: "p300", isFirstListing: true, seenIds: firstPage, isWholeEventShown: false })).state;

    it("doesn't count photos the grid hasn't loaded yet as new, and stops waiting for the deleted one", () => {
      const { fresh, state } = takeListing(beforeDelete, { ...partlyLoaded, photos: everyPhoto });
      expect(fresh).toEqual([]);
      expect(state.waiting).toEqual([]);
      expect(state.newestChecked).toBe("p300");
    });

    it("still finds a photo added since", () => {
      const { fresh, state } = takeListing(beforeDelete, { ...partlyLoaded, photos: [...everyPhoto, photo("p302")] });
      expect(fresh).toEqual([photo("p302")]);
      expect(state.waiting).toEqual([photo("p302")]);
    });

    it("finds a photo added just before the guest's own upload", () => {
      const own = photo("p303", "Cleo");
      const photos = [...everyPhoto, photo("p302"), own];
      const { fresh } = takeListing(beforeDelete, { ...partlyLoaded, photos, seenIds: new Set([...firstPage, own.id]), ownUploads: new Set([own.id]) });
      expect(fresh).toEqual([photo("p302")]);
    });

    it("counts a photo the grid hasn't loaded as old even when it comes just before the last one it has", () => {
      const onlyNewest = listing({ photos: [photo("p1"), photo("p2"), photo("p3")], after: "p0", isStartDeleted: true, seenIds: new Set(["p2"]), isWholeEventShown: false });
      expect(takeListing(NO_CHECKS_YET, onlyNewest).fresh).toEqual([photo("p3")]);
    });

    it("keeps waiting for a new photo that is still listed", () => {
      const waitingForP302 = takeListing(beforeDelete, listing({ photos: [photo("p302")], after: "p301", seenIds: firstPage, isWholeEventShown: false })).state;
      const { fresh, state } = takeListing(waitingForP302, { ...partlyLoaded, photos: [...everyPhoto, photo("p302")] });
      expect(fresh).toEqual([]);
      expect(state.waiting).toEqual([photo("p302")]);
    });

    it("finds every unseen photo when the page has shown the whole event", () => {
      const whole = listing({ photos: [photo("p1"), photo("p2"), photo("p3")], after: "p0", isStartDeleted: true, seenIds: new Set(["p1", "p3"]) });
      expect(takeListing(NO_CHECKS_YET, whole).fresh).toEqual([photo("p2")]);
    });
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
