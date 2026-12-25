import { describe, expect, it } from "vitest";
import { hasReachedServer, isDraft, type Field } from "../src/features/host-event-page/client/_drafts";
import { afterDone, afterSave, failuresLast, spotOnPage } from "../src/features/host-event-page/client/_edit-event";
import { saveQueue } from "../src/features/host-event-page/client/_save-queue";

const field = (name: string, value: string, saved: string, kind = "text", form = "/host/events/7/welcome"): Field => ({ form, name, kind, value, saved });

describe("what counts as unsaved", () => {
  it("is anything that differs from what the server saved", () => {
    expect(isDraft(field("note", "Hello", ""), [])).toBe(true);
    expect(isDraft(field("note", "Hello", "Hello"), [])).toBe(false);
    expect(isDraft(field("protect", "on", "off", "checkbox"), [])).toBe(true);
  });

  it("is only what was typed since, while a save is on its way", () => {
    const sent = [field("note", "Hello", ""), field("signature", "Maya", "")];
    expect(isDraft(field("note", "Hello", ""), sent)).toBe(false);
    expect(isDraft(field("note", "Hello all", ""), sent)).toBe(true);
    expect(isDraft(field("note", "", ""), sent)).toBe(true);
  });

  it("does not take the sent value of another form's field with the same name", () => {
    const sent = [field("email", "ann@example.com", "", "email", "/host/events/7/invites")];
    expect(isDraft(field("email", "ann@example.com", "", "email", "/host/events/7/other"), sent)).toBe(true);
  });

  it("is never a hidden field, which nobody typed in", () => {
    expect(isDraft(field("cover", "b", "a", "hidden"), [])).toBe(false);
  });

  it("is never the event's name typed to delete it, so Cancel doesn't ask to discard it", () => {
    expect(isDraft(field("confirm_name", "Party", "", "text", "/host/events/7/delete"), [])).toBe(false);
  });
});

describe("a save that got no answer", () => {
  const before = [field("note", "Old", "Old"), field("signature", "Maya", "Maya")];
  const sent = [field("note", "New", "Old"), field("signature", "Maya", "Maya")];

  it("was saved when the server now shows what was sent and didn't before", () => {
    expect(hasReachedServer({ sent, before, now: [field("note", "New", "New"), field("signature", "Maya", "Maya")] })).toBe(true);
  });

  it("wasn't saved when the server still shows the old value, or something else", () => {
    expect(hasReachedServer({ sent, before, now: before })).toBe(false);
    expect(hasReachedServer({ sent, before, now: [field("note", "Theirs", "Theirs"), field("signature", "Maya", "Maya")] })).toBe(false);
  });

  it("isn't claimed as saved when nothing on the page can tell, as with an invitation or the same value again", () => {
    const empty = [field("email", "", "", "email")];
    expect(hasReachedServer({ sent: [field("email", "ann@example.com", "", "email")], before: empty, now: empty })).toBe(false);
    expect(hasReachedServer({ sent: before, before, now: before })).toBe(false);
    expect(hasReachedServer({ sent: [], before: [], now: [] })).toBe(false);
  });

  it("was saved when its form is gone, as after extending the event", () => {
    expect(hasReachedServer({ sent: [], before: [], now: null })).toBe(true);
  });

  it("goes by the switch for a new password, and by the stored time for a reveal, because the page shows neither typed value", () => {
    const turnedOn = [field("protect", "on", "off", "checkbox"), field("password", "hunter22", "", "password")];
    const off = [field("protect", "off", "off", "checkbox"), field("password", "", "", "password")];
    const on = [field("protect", "on", "on", "checkbox"), field("password", "", "", "password")];
    expect(hasReachedServer({ sent: turnedOn, before: off, now: on })).toBe(true);
    const time = (ms: string, local: string) => [field("reveal_at", ms, ms, "hidden"), field("reveal_local", local, "", "datetime-local")];
    expect(hasReachedServer({ sent: time("5000", "2030-01-01T10:00"), before: time("", ""), now: time("5000", "") })).toBe(true);
  });
});

describe("after a save", () => {
  const end = { isSaved: true, isSheetOpen: true, isInList: false, staysOpen: false, hasDrafts: false };

  it("says what went wrong in the sheet, or in a toast when the sheet was closed or is the list of switches", () => {
    expect(afterSave({ ...end, isSaved: false })).toBe("say-in-sheet");
    expect(afterSave({ ...end, isSaved: false, isSheetOpen: false })).toBe("say-in-toast");
    expect(afterSave({ ...end, isSaved: false, isInList: true })).toBe("say-in-toast");
  });

  it("closes a sheet that is done, unless it is a list or more was typed", () => {
    expect(afterSave(end)).toBe("close-sheet");
    expect(afterSave({ ...end, staysOpen: true })).toBe("stay-open");
    expect(afterSave({ ...end, isInList: true })).toBe("stay-open");
    expect(afterSave({ ...end, hasDrafts: true })).toBe("stay-open");
  });
});

it("Done keeps the host in Edit event when a save failed or a sheet was opened meanwhile, and starts the page again after a change", () => {
  const done = { hasFailed: false, hasOpenSheet: false, hasSaved: true, isUploading: false };
  expect(afterDone(done)).toBe("reload");
  expect(afterDone({ ...done, hasFailed: true })).toBe("stay");
  expect(afterDone({ ...done, hasOpenSheet: true })).toBe("stay");
  expect(afterDone({ ...done, isUploading: true })).toBe("close");
  expect(afterDone({ ...done, hasSaved: false })).toBe("close");
});

it("tells of failures after successes, so the message left on screen is a failure", () => {
  const results = [{ id: 1, message: "Couldn’t save." }, { id: 2, message: null }, { id: 3, message: "You’re signed out." }, { id: 4, message: null }];
  expect(failuresLast(results).map(({ id }) => id)).toEqual([2, 4, 1, 3]);
});

it("a pencil whose part isn't on the page becomes a row above the photos", () => {
  expect(spotOnPage("part", true)).toBe("part");
  expect(spotOnPage("part", false)).toBe("gap");
  expect(spotOnPage("under-header", false)).toBe("under-header");
});

describe("the queue of saves", () => {
  it("runs one at a time, in order, and says how many wait behind", async () => {
    const seen: string[] = [];
    const queue = saveQueue(() => {});
    const job = (name: string) => async () => {
      seen.push(`${name} starts, ${queue.waiting()} wait`);
      await Promise.resolve();
      seen.push(`${name} ends`);
    };
    queue.add(job("a"));
    queue.add(job("b"));
    await queue.whenEmpty();
    expect(seen).toEqual(["a starts, 1 wait", "a ends", "b starts, 0 wait", "b ends"]);
  });

  it("goes on after a save that breaks, and hands over the error", async () => {
    const errors: unknown[] = [];
    const seen: string[] = [];
    const queue = saveQueue((error) => errors.push(error));
    const broken = new Error("no grid");
    queue.add(() => Promise.reject(broken));
    queue.add(async () => void seen.push("next"));
    await queue.whenEmpty();
    expect(errors).toEqual([broken]);
    expect(seen).toEqual(["next"]);
  });

  it("isn't empty until a save added while waiting has ended too", async () => {
    const seen: string[] = [];
    const queue = saveQueue(() => {});
    queue.add(async () => queue.add(async () => void seen.push("added later")));
    await queue.whenEmpty();
    expect(seen).toEqual(["added later"]);
  });
});
