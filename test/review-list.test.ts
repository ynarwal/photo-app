import { expect, it } from "vitest";
import { doneMessage, nearestFirst, reviewAt, settleTime, withCount } from "../src/features/host-event-page/client/_review-list";

const PHOTO = "11111111-2222-3333-4444-555555555555";

it("reads which row and what was asked from a review form's address", () => {
  expect(reviewAt(`/host/events/7/review/${PHOTO}/approve`)).toEqual({ row: `review/${PHOTO}`, verb: "approve" });
  expect(reviewAt("/host/events/7/review/all/approve")).toEqual({ row: "review/all", verb: "approve" });
  expect(reviewAt(`/host/events/7/reports/${PHOTO}/keep`)).toEqual({ row: `reports/${PHOTO}`, verb: "keep" });
  expect(reviewAt(`/host/events/7/reports/${PHOTO}/delete`)).toEqual({ row: `reports/${PHOTO}`, verb: "delete" });
});

it("leaves every other form on the page alone", () => {
  for (const path of ["/host/events/7", "/host/events/7/checklist", "/host/events/7/details", `/host/events/7/review/${PHOTO}/constructor`]) expect(reviewAt(path), path).toBeNull();
});

it("goes to the next row, then back up the list", () => {
  expect(nearestFirst(["a", "b", "c", "d"], 1)).toEqual(["c", "d", "a"]);
  expect(nearestFirst(["a", "b", "c", "d"], 3)).toEqual(["c", "b", "a"]);
  expect(nearestFirst(["a", "b"], -1)).toEqual(["a", "b"]);
  expect(nearestFirst(["a"], 0)).toEqual([]);
});

it("writes the new count into the heading", () => {
  expect(withCount("To review (20)", 19)).toBe("To review (19)");
  expect(withCount("Reported by guests (1,001)", 1000)).toBe("Reported by guests (1,000)");
});

it("says what was done, and when the list is empty", () => {
  expect(doneMessage("approve", 3)).toBe("Approved");
  expect(doneMessage("keep", 1)).toBe("Kept");
  expect(doneMessage("delete", 0)).toBe("Deleted. Nothing left to review.");
});

it("waits long enough to see a photo that moved, and to outlast a double tap", () => {
  expect(settleTime(600)).toBe(250);
  expect(settleTime(300)).toBe(250);
  expect(settleTime(100)).toBe(400);
  expect(settleTime(0)).toBe(500);
});
