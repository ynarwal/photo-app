import { describe, expect, it } from "vitest";
import { readCoverPage } from "../src/features/host-event-page/client/_cover-page";
import { isSeenAtOnce, leavesEvent, outlineBox, staysOpen } from "../src/features/host-event-page/client/_edit-event";
import { NO_SIGNAL, TRY_AGAIN, readSaveAnswer } from "../src/features/host-event-page/client/_save-answer";

const at = (path: string) => `https://x.test/host/events/7/${path}`;

describe("a save from Edit event", () => {
  it("keeps a list open after a save, and closes a sheet that is done", () => {
    for (const path of ["challenges", "challenges/3/up", "invites", "invites/9/remove", "invite-only", "password?from=edit"]) expect(staysOpen(at(path)), path).toBe(true);
    for (const path of ["details?from=edit", "welcome", "reveal", "extend"]) expect(staysOpen(at(path)), path).toBe(false);
  });

  it("follows a save that replaces the link, ends the event or takes a payment", () => {
    for (const path of ["revoke", "delete", "upgrade", "use-prepaid"]) expect(leavesEvent(at(path)), path).toBe(true);
    for (const path of ["details", "challenges/3/remove", "extend", "invites"]) expect(leavesEvent(at(path)), path).toBe(false);
  });

  it("says guests see it now only for what is on their page", () => {
    for (const path of ["details", "welcome", "challenges/3/remove"]) expect(isSeenAtOnce(at(path)), path).toBe(true);
    for (const path of ["approval", "password", "reveal", "extend", "just-me"]) expect(isSeenAtOnce(at(path)), path).toBe(false);
  });
});

describe("the answer to a save", () => {
  const page = { path: "/host/events/7/edit", status: 200, contentType: "text/html; charset=utf-8", body: "<div>" };

  it("is saved when it ends on one of the event's host pages", () => {
    expect(readSaveAnswer(page)).toEqual({ isSaved: true });
    expect(readSaveAnswer({ ...page, path: "/host/events/7/settings" })).toEqual({ isSaved: true });
  });

  it("passes on the server's reason when it gives a short one in plain text", () => {
    const refused = { path: "/host/events/7/details", status: 400, contentType: "text/plain; charset=utf-8", body: "Give the event a name." };
    expect(readSaveAnswer(refused)).toEqual({ isSaved: false, message: "Give the event a name." });
    expect(readSaveAnswer({ ...refused, body: "" })).toEqual({ isSaved: false, message: TRY_AGAIN });
    expect(readSaveAnswer({ ...refused, body: "x".repeat(201) })).toEqual({ isSaved: false, message: TRY_AGAIN });
    expect(readSaveAnswer({ ...refused, contentType: "text/html", body: "<h1>Oops</h1>" })).toEqual({ isSaved: false, message: TRY_AGAIN });
  });

  it("isn't saved when the host was signed out, though the sign-in page answers 200", () => {
    expect(readSaveAnswer({ ...page, path: "/login" })).toEqual({ isSaved: false, message: "You’re signed out. Sign in again to save." });
  });

  it("isn't saved when it ends anywhere else, or fails", () => {
    expect(readSaveAnswer({ ...page, path: "/" })).toEqual({ isSaved: false, message: TRY_AGAIN });
    expect(readSaveAnswer({ ...page, status: 500 })).toEqual({ isSaved: false, message: TRY_AGAIN });
    expect(NO_SIGNAL).toContain("signal");
  });
});

describe("the outline round part of the header", () => {
  const header = { left: 0, top: 50, right: 360, bottom: 120 };
  const gaps = { above: 4, left: 4, right: 4, edge: 0 };
  const name = { left: 16, top: 60, right: 100, bottom: 80 };
  const date = { left: 16, top: 84, right: 200, bottom: 100 };

  it("goes round the pieces, measured from the header's corner", () => {
    expect(outlineBox([name, date], header, { gaps, rowEnd: null })).toEqual({ left: 12, top: 6, right: 204, bottom: 54 });
  });

  it("reaches the end of the row when it fills it, but never past the header", () => {
    expect(outlineBox([name], header, { gaps, rowEnd: 344 })?.right).toBe(348);
    expect(outlineBox([name], header, { gaps, rowEnd: 359 })?.right).toBe(360);
    expect(outlineBox([{ left: 0, top: 50, right: 40, bottom: 120 }], header, { gaps, rowEnd: null })).toEqual({ left: 0, top: 0, right: 44, bottom: 70 });
  });

  it("stands further out at the sides, but keeps clear of the screen's edge", () => {
    const wide = { above: 4, left: 12, right: 12, edge: 8 };
    expect(outlineBox([name], header, { gaps: wide, rowEnd: 344 })).toEqual({ left: 8, top: 6, right: 352, bottom: 34 });
    expect(outlineBox([{ ...name, left: 40 }], header, { gaps: wide, rowEnd: 320 })).toEqual({ left: 28, top: 6, right: 332, bottom: 34 });
  });

  it("isn't drawn when every piece is hidden", () => {
    expect(outlineBox([], header, { gaps, rowEnd: 344 })).toBeNull();
    expect(outlineBox([{ left: 0, top: 0, right: 0, bottom: 0 }], header, { gaps, rowEnd: 344 })).toBeNull();
    expect(outlineBox([{ left: 0, top: 0, right: 0, bottom: 0 }, name], header, { gaps, rowEnd: null })?.left).toBe(12);
  });
});

it("reads a page of cover photos, and refuses anything else", () => {
  expect(readCoverPage({ more: true, ids: ["a", "b"], names: ["Ana", "Ben"] })).toEqual({ more: true, photos: [{ id: "a", name: "Ana" }, { id: "b", name: "Ben" }] });
  for (const answer of [null, "x", {}, { more: true }, { more: "yes", ids: [], names: [] }, { more: false, ids: "a", names: [] }, { more: false, ids: [] }]) expect(readCoverPage(answer)).toBeNull();
});
