import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createToasts, dialogsInFront, TOAST_MS } from "../src/client/_toast";
import { Toast } from "../src/core/toast";
import { EVENT_PAGE_CSS } from "../src/features/event-page/styles";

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
  // Each call is another page script with its own timer, all on this one screen.
  const start = () => createToasts({
    turn: () => (onScreen === null ? null : timesShown),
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

  it("tells a failure, which Escape closes, from a message that passes by itself", () => {
    const kinds: string[] = [];
    const toasts = createToasts({ turn: () => null, show: (message, kind) => void kinds.push(`${message}: ${kind}`), hide() {} });
    toasts.showToast("Saved");
    toasts.showError("Couldn’t save");
    expect(kinds).toEqual(["Saved: passing", "Couldn’t save: failure"]);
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

  it("keeps a notice, which passes like any message, until it is hidden", () => {
    const kinds: string[] = [];
    const toasts = createToasts({
      turn: () => (onScreen === null ? null : timesShown),
      show(message, kind) {
        onScreen = message;
        timesShown++;
        kinds.push(kind);
      },
      hide() {
        onScreen = null;
      },
    });
    toasts.showNotice("Sent. The host approves each photo before anyone else sees it.");
    vi.advanceTimersByTime(60 * 60_000);
    expect(onScreen).toBe("Sent. The host approves each photo before anyone else sees it.");
    expect(kinds).toEqual(["passing"]);
    toasts.hideToast("Sent. The host approves each photo before anyone else sees it.");
    expect(onScreen).toBeNull();
  });

  it("forgets an earlier message's timer when a notice replaces it", () => {
    const toasts = start();
    toasts.showToast("Saved");
    toasts.showNotice("Waiting");
    vi.advanceTimersByTime(TOAST_MS);
    expect(onScreen).toBe("Waiting");
  });

  it("keeps a message for as long as its caller asks", () => {
    start().showToast("Opening the photo…", 60_000);
    vi.advanceTimersByTime(59_999);
    expect(onScreen).toBe("Opening the photo…");
  });
});

describe("when two page scripts show messages in the same place", () => {
  let onScreen: string | null;
  let turns: number;
  const start = () => createToasts({
    turn: () => (onScreen === null ? null : turns),
    show(message) {
      onScreen = message;
      turns++;
    },
    hide() {
      onScreen = null;
    },
  });

  beforeEach(() => {
    vi.useFakeTimers();
    onScreen = null;
    turns = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("one script's timer never hides the other's failure", () => {
    const [guest, notifications] = [start(), start()];
    guest.showToast("Link copied");
    vi.advanceTimersByTime(5000);
    notifications.showError("Couldn’t change notifications.");
    vi.advanceTimersByTime(60_000);
    expect(onScreen).toBe("Couldn’t change notifications.");
  });

  it("one script's timer never hides the same words shown later by the other", () => {
    const [host, share] = [start(), start()];
    host.showToast("Copied");
    vi.advanceTimersByTime(5000);
    share.showToast("Copied");
    vi.advanceTimersByTime(7999);
    expect(onScreen).toBe("Copied");
    vi.advanceTimersByTime(1);
    expect(onScreen).toBeNull();
  });

  it("a success clears its own script's failure, and not one that has replaced it", () => {
    const [guest, notifications] = [start(), start()];
    guest.showError("Couldn’t save.");
    notifications.showError("Couldn’t change notifications.");
    guest.hideToast("Couldn’t save.");
    expect(onScreen).toBe("Couldn’t change notifications.");
    notifications.hideToast("Couldn’t change notifications.");
    expect(onScreen).toBeNull();
  });

  it("closing by hand works whichever script showed it, and happens once", () => {
    const [guest, notifications] = [start(), start()];
    notifications.showError("Couldn’t change notifications.");
    expect(guest.dismiss()).toBe(true);
    expect(onScreen).toBeNull();
    expect(notifications.dismiss()).toBe(false);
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
  const failure = /(Could|Did|Can)n?’t|CANT_|TRY_AGAIN|NO_SIGNAL|\bmessage\)/i;
  expect(callsWith("showToast", failure)).toEqual([]);
  expect(callsWith("showError", failure).length).toBeGreaterThan(15);
});

function wordsPassedTo(name: string, source: string): string[] {
  return [...source.matchAll(new RegExp(`\\.?${name}\\(([^()]+)\\)`, "g"))].map((call) => call[1]!).filter((words) => !words.includes(": string"));
}

it("clears each failure once the same action works, unless its success shows a message of its own", () => {
  const leftOnScreen = Object.entries(SOURCES)
    .filter(([, source]) => source.includes("showError"))
    .flatMap(([path, source]) => {
      const failures = [...wordsPassedTo("showErrorToast", source), ...wordsPassedTo("showError", source)].filter((words) => !words.includes(", "));
      const cleared = wordsPassedTo("hideToast", source);
      return failures.filter((words) => !cleared.includes(words)).map((words) => `${path.split("/").at(-1)}: ${words}`);
    });
  expect(leftOnScreen.sort()).toEqual([
    'edit-event.ts: "Couldn’t show the change. Reload the page."',
    'edit-event.ts: "Some settings didn’t load. Reload the page and try again."',
    'edit-event.ts: message',
    'guest.ts: "Couldn’t copy the link."',
    'guest.ts: failure.message',
    'host-share.ts: "Couldn’t copy the link."',
    'host-share.ts: "Couldn’t copy the link."',
    'host.ts: sent.message',
    'photo-link.ts: "Couldn’t copy the link."',
    'review-list.ts: sent.message',
    'viewer-album-pick.ts: "Couldn’t change the album."',
    'viewer-cover.ts: "Couldn’t set the cover photo."',
  ]);
});

describe("a message over the photo viewer and the cover", () => {
  it("lets a swipe start on its words but not on its close button, except behind the open comments", () => {
    expect(EVENT_PAGE_CSS).toContain("#viewer:not(:has(#comments-panel.open)) > #toast { pointer-events: none; }");
    expect(EVENT_PAGE_CSS).toContain("#viewer > #toast #toast-dismiss { pointer-events: auto; }");
  });

  it("is dark on the cover, whose own close button's place is not passed on to the message's", () => {
    expect(EVENT_PAGE_CSS).toMatch(/#cover-view \{[^}]*--toast-material: rgba\(58, 58, 58/);
    expect(EVENT_PAGE_CSS).toMatch(/#cover-view > button \{ position: absolute/);
    expect(EVENT_PAGE_CSS).not.toMatch(/#cover-view button/);
  });
});
