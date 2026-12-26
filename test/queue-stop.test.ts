import { describe, expect, it } from "vitest";
import { noTryOutRoomForClipMessage, triedOutMessage } from "../src/core/event-start";
import { heldBack } from "../src/features/event-page/client/_queue-stop";
import { responseOutcome } from "../src/features/event-page/client/_send-photo";
import { createUploadStatus } from "../src/features/event-page/client/_upload-status";
import { refuseOverLimit } from "../src/features/photo-files/upload";
import { fullEventMessage } from "../src/features/plans/limits";

const CHECKS = { recent: { n: 500, eventPhotos: 0 }, album: undefined, copy: undefined };

function queue() {
  return [
    { name: "refused", state: "failed", clip: null },
    { name: "on its way", state: "uploading", clip: null },
    { name: "next", state: "waiting", clip: null },
    { name: "after a drop", state: "retrying", clip: null },
    { name: "last", state: "waiting", clip: null },
    { name: "video", state: "waiting", clip: {} },
  ];
}

function timesSaid(phrase: RegExp, text: string): number {
  return text.match(new RegExp(phrase.source, "gi"))?.length ?? 0;
}

describe("after a refusal", () => {
  it("stops the photos still waiting when the guest hit the hourly limit", () => {
    expect(heldBack({ limited: true }, queue()).map((p) => p.name)).toEqual(["next", "after a drop", "last"]);
  });

  it("stops the photos still waiting when the event is full", () => {
    expect(heldBack({ full: true }, queue()).map((p) => p.name)).toEqual(["next", "after a drop", "last"]);
  });

  it("stops the photos still waiting when the event hasn't started", () => {
    expect(heldBack({ notStarted: true }, queue()).map((p) => p.name)).toEqual(["next", "after a drop", "last"]);
  });

  it("keeps sending the rest after a dropped connection, a busy server or another refusal", () => {
    expect(heldBack({ limited: false, full: false }, queue())).toEqual([]);
    expect(heldBack({}, queue())).toEqual([]);
  });
});

describe("what the server's refusal means", () => {
  it("reads the server's full-event message as the event being full", async () => {
    const message = fullEventMessage("free", 2_000)!;
    expect(responseOutcome(403, message)).toEqual({ kind: "full", message });
    expect(responseOutcome(403, "Enter your name first.").kind).toBe("turned-down");
  });

  it("reads the server's words for an event that hasn't started, but lets photos follow a clip that had no room", () => {
    const event = { event_date: "2031-01-02", end_date: null };
    for (const isHost of [true, false]) {
      const message = triedOutMessage(event, isHost);
      expect(responseOutcome(403, message)).toEqual({ kind: "not-started", message });
      expect(responseOutcome(403, noTryOutRoomForClipMessage(event, isHost)).kind).toBe("turned-down");
    }
  });

  it("says try again at most once for the hourly limit", async () => {
    const refusal = refuseOverLimit(CHECKS)!;
    expect(refusal.status).toBe(429);
    for (const text of [await refusal.text(), "", "This event has had a lot of photos."]) {
      const outcome = responseOutcome(429, text);
      expect(outcome.kind).toBe("limited");
      expect(timesSaid(/try again/, "message" in outcome ? outcome.message : "")).toBe(1);
    }
  });
});

it("shows one line for every photo the full event turned away, saying what happened and what to do", () => {
  const button = { hidden: false, textContent: "", type: "", addEventListener() {} };
  const status = { hidden: true, textContent: "", replaceChildren() {} };
  const show = createUploadStatus({ status, announcer: { hidden: true, textContent: "" }, makeRetryButton: () => button, retryAll: () => {} });
  show({ total: 6, finished: 1, failed: 5, blocked: 0, waitingOnLimit: false, isEventFull: true });
  expect(button.textContent).toBe("This event is full, so 5 photos weren’t added. Once the host makes room, tap to send them");
  show({ total: 2, finished: 1, failed: 1, blocked: 0, waitingOnLimit: false, isEventFull: true });
  expect(button.textContent).toBe("This event is full, so 1 photo wasn’t added. Once the host makes room, tap to send it");
});

it("says why photos weren't added to an event that hasn't started", () => {
  const button = { hidden: false, textContent: "", type: "", addEventListener() {} };
  const status = { hidden: true, textContent: "", replaceChildren() {} };
  const show = createUploadStatus({ status, announcer: { hidden: true, textContent: "" }, makeRetryButton: () => button, retryAll: () => {} });
  const whyNotStarted = "This event hasn’t started.";
  show({ total: 3, finished: 1, failed: 2, blocked: 0, waitingOnLimit: false, whyNotStarted });
  expect(button.textContent).toBe("2 photos weren’t added. This event hasn’t started. Then tap to send them");
  show({ total: 1, finished: 0, failed: 1, blocked: 0, waitingOnLimit: false, whyNotStarted });
  expect(button.textContent).toBe("1 photo wasn’t added. This event hasn’t started. Then tap to send it");
});
