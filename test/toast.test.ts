import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createToasts, dialogsInFront, TOAST_MS } from "../src/client/_toast";
import { Toast } from "../src/core/toast";

it("the shared toast markup is a status popover", () => {
  const html = String(Toast());
  expect(html).toContain('id="toast"');
  expect(html).toContain('role="status"');
  expect(html).toContain('popover="manual"');
});

it("has a dismiss button with a name, outside the words a screen reader announces", () => {
  const html = String(Toast());
  expect(html).toMatch(/<p id="toast-message" role="status"><\/p><button type="button" id="toast-dismiss" aria-label="Dismiss message">/);
  expect(html.match(/role="status"/g)).toHaveLength(1);
});

describe("how long a message stays", () => {
  let onScreen: string | null;
  let timesShown: number;
  const start = () => createToasts({
    show(message) {
      onScreen = message;
      timesShown++;
    },
    hide() {
      onScreen = null;
    },
  });

  beforeEach(() => {
    vi.useFakeTimers();
    onScreen = null;
    timesShown = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps an ordinary message for 8 seconds", () => {
    start().showToast("Saved");
    expect(TOAST_MS).toBe(8000);
    vi.advanceTimersByTime(7999);
    expect(onScreen).toBe("Saved");
    vi.advanceTimersByTime(1);
    expect(onScreen).toBeNull();
    expect(timesShown).toBe(1);
  });

  it("keeps a failure until the person dismisses it", () => {
    const toasts = start();
    toasts.showError("Couldn’t save. Try again.");
    vi.advanceTimersByTime(60 * 60_000);
    expect(onScreen).toBe("Couldn’t save. Try again.");
    toasts.dismiss();
    expect(onScreen).toBeNull();
  });

  it("takes a failure away once the same action succeeds, and leaves another action's failure", () => {
    const toasts = start();
    toasts.showError("Couldn’t post the comment.");
    toasts.hideToast("Couldn’t delete the comment.");
    expect(onScreen).toBe("Couldn’t post the comment.");
    toasts.hideToast("Couldn’t post the comment.");
    expect(onScreen).toBeNull();
  });

  it("replaces an old message, whose timer no longer counts", () => {
    const toasts = start();
    toasts.showToast("Link copied");
    vi.advanceTimersByTime(5000);
    toasts.showToast("Saved");
    vi.advanceTimersByTime(5000);
    expect(onScreen).toBe("Saved");
    toasts.showError("Couldn’t save. Try again.");
    vi.advanceTimersByTime(60_000);
    expect(onScreen).toBe("Couldn’t save. Try again.");
    toasts.showToast("Saved");
    vi.advanceTimersByTime(TOAST_MS);
    expect(onScreen).toBeNull();
  });

  it("shows the same failure again when the action fails again", () => {
    const toasts = start();
    toasts.showError("Couldn’t save. Try again.");
    toasts.showError("Couldn’t save. Try again.");
    expect(timesShown).toBe(2);
  });

  it("keeps a message for as long as its caller asks", () => {
    start().showToast("Opening the photo…", 60_000);
    vi.advanceTimersByTime(59_999);
    expect(onScreen).toBe("Opening the photo…");
  });
});

describe("which open sheet a message sits in", () => {
  const dialog = (name: string, open = true, isConnected = true) => ({ name, open, isConnected });
  const names = (dialogs: { name: string }[]) => dialogs.map(({ name }) => name);

  it("is the last one opened, whatever its place on the page", () => {
    const viewer = dialog("viewer");
    const comments = dialog("comments");
    expect(names(dialogsInFront(dialogsInFront([], [viewer]), [comments]))).toEqual(["viewer", "comments"]);
    expect(names(dialogsInFront(dialogsInFront([], [comments]), [viewer]))).toEqual(["comments", "viewer"]);
  });

  it("forgets a sheet that closed or left the page", () => {
    const viewer = dialog("viewer");
    const sheet = dialog("sheet");
    const open = dialogsInFront([], [viewer, sheet]);
    sheet.open = false;
    expect(names(dialogsInFront(open, [sheet]))).toEqual(["viewer"]);
    viewer.isConnected = false;
    expect(names(dialogsInFront(open, []))).toEqual([]);
  });

  it("puts a sheet that closed and opened again in front", () => {
    const [first, second] = [dialog("first"), dialog("second")];
    expect(names(dialogsInFront([first, second], [first]))).toEqual(["second", "first"]);
  });
});

const SOURCES = import.meta.glob<string>("../src/**/client/**/*.ts", { query: "?raw", import: "default", eager: true });

function callsWith(name: string, words: RegExp): string[] {
  return Object.entries(SOURCES).flatMap(([path, source]) =>
    source
      .split("\n")
      .filter((line) => line.includes(`${name}(`) && words.test(line))
      .map((line) => `${path}: ${line.trim()}`),
  );
}

it("never puts a failure in a message that goes away by itself", () => {
  const failure = /(Could|Did|Can)n?’t|CANT_|TRY_AGAIN/i;
  expect(callsWith("showToast", failure)).toEqual([]);
  expect(callsWith("showError", failure).length).toBeGreaterThan(15);
});
