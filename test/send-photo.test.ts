import { beforeAll, describe, expect, it } from "vitest";

type SendPhoto = typeof import("../src/features/event-page/client/_send-photo");

let responseOutcome: SendPhoto["responseOutcome"];
let CONNECTION_DROPPED: SendPhoto["CONNECTION_DROPPED"];
let stallTiming: SendPhoto["stallTiming"];
let isStalled: SendPhoto["isStalled"];
let bytesPerSecond: SendPhoto["bytesPerSecond"];
let asksForWholePhoto: SendPhoto["asksForWholePhoto"];
let originalOutcome: SendPhoto["originalOutcome"];

beforeAll(async () => {
  ({ responseOutcome, CONNECTION_DROPPED, stallTiming, isStalled, bytesPerSecond, asksForWholePhoto, originalOutcome } = await import("../src/features/event-page/client/_send-photo"));
});

describe("responseOutcome", () => {
  it("counts only 201 as saved", () => {
    expect(responseOutcome(201, '{"id":"p1"}')).toEqual({ kind: "saved" });
    expect(responseOutcome(201, "")).toEqual({ kind: "saved" });
  });

  it("turns down other 2xx answers", () => {
    expect(responseOutcome(200, "")).toEqual({ kind: "turned-down", message: "The server turned it down." });
    expect(responseOutcome(202, "Accepted")).toEqual({ kind: "turned-down", message: "Accepted" });
    expect(responseOutcome(204, "")).toEqual({ kind: "turned-down", message: "The server turned it down." });
  });

  it("marks 429 as limited, with the server's words or a fallback", () => {
    expect(responseOutcome(429, "This event has had a lot of photos.")).toEqual({
      kind: "limited",
      message: "This event has had a lot of photos. Try again in a while.",
    });
    expect(responseOutcome(429, "")).toEqual({ kind: "limited", message: "Too many photos. Try again in a while." });
  });

  it("treats 408 and every 5xx as temporary, ignoring the server's words", () => {
    for (const status of [408, 500, 502, 503, 504, 599]) {
      expect(responseOutcome(status, "Something broke")).toEqual({ kind: "temporary", message: "The server was busy." });
    }
  });

  it("turns down the 4xx answers next to the special ones", () => {
    for (const status of [407, 409, 428, 430, 499]) {
      expect(responseOutcome(status, "")).toEqual({ kind: "turned-down", message: "The server turned it down." });
    }
  });

  it("turns down other 4xx answers with the server's words or a fallback", () => {
    for (const status of [400, 401, 403, 404, 410, 413, 415, 422]) {
      expect(responseOutcome(status, "This photo is too big.")).toEqual({ kind: "turned-down", message: "This photo is too big." });
      expect(responseOutcome(status, "")).toEqual({ kind: "turned-down", message: "The server turned it down." });
    }
  });

  it("turns down a 413 like any other refusal", () => {
    expect(responseOutcome(413, "This photo is over 25 MB.")).toEqual({ kind: "turned-down", message: "This photo is over 25 MB." });
  });

  it("turns down answers with no status, a 1xx or a 3xx", () => {
    for (const status of [0, 100, 301, 302, 304]) {
      expect(responseOutcome(status, "")).toEqual({ kind: "turned-down", message: "The server turned it down." });
    }
    expect(responseOutcome(0, "Blocked")).toEqual({ kind: "turned-down", message: "Blocked" });
  });
});

describe("CONNECTION_DROPPED", () => {
  it("is a temporary failure, used for network errors and stalled uploads", () => {
    expect(CONNECTION_DROPPED).toEqual({ kind: "temporary", message: "The connection dropped." });
  });
});

describe("stallTiming", () => {
  it("gives up after 30 seconds and checks every second by default", () => {
    expect(stallTiming(undefined)).toEqual({ stallMs: 30000, checkEveryMs: 1000 });
  });

  it("uses an override, checking at least every second", () => {
    expect(stallTiming(1500)).toEqual({ stallMs: 1500, checkEveryMs: 1000 });
    expect(stallTiming(1001)).toEqual({ stallMs: 1001, checkEveryMs: 1000 });
    expect(stallTiming(1000)).toEqual({ stallMs: 1000, checkEveryMs: 1000 });
    expect(stallTiming(999)).toEqual({ stallMs: 999, checkEveryMs: 999 });
    expect(stallTiming(500)).toEqual({ stallMs: 500, checkEveryMs: 500 });
  });

  it("keeps an override of zero", () => {
    expect(stallTiming(0)).toEqual({ stallMs: 0, checkEveryMs: 0 });
  });
});

describe("isStalled", () => {
  it("waits until the full stall time has passed since the last progress", () => {
    expect(isStalled(100000 + 29999, 100000, 30000)).toBe(false);
    expect(isStalled(100000 + 30000, 100000, 30000)).toBe(true);
    expect(isStalled(100000 + 30001, 100000, 30000)).toBe(true);
  });

  it("is not stalled right after progress", () => {
    expect(isStalled(5000, 5000, 30000)).toBe(false);
    expect(isStalled(5001, 5000, 1500)).toBe(false);
  });

  it("uses the stall time it is given", () => {
    expect(isStalled(6499, 5000, 1500)).toBe(false);
    expect(isStalled(6500, 5000, 1500)).toBe(true);
  });
});

describe("bytesPerSecond", () => {
  it("divides the bytes sent by the seconds taken", () => {
    expect(bytesPerSecond(1000, 2000)).toBe(500);
    expect(bytesPerSecond(3_000_000, 1500)).toBe(2_000_000);
  });

  it("counts anything under a millisecond as one millisecond", () => {
    expect(bytesPerSecond(1000, 0)).toBe(1_000_000);
    expect(bytesPerSecond(1000, 0.5)).toBe(1_000_000);
    expect(bytesPerSecond(1000, 1)).toBe(1_000_000);
  });

  it("uses the real time once it is over a millisecond", () => {
    expect(bytesPerSecond(1000, 4)).toBe(250_000);
  });

  it("measures nothing sent as zero", () => {
    expect(bytesPerSecond(0, 2000)).toBe(0);
  });
});

describe("asksForWholePhoto", () => {
  it("is true only for a 409 whose answer asks for the whole photo", () => {
    expect(asksForWholePhoto(409, '{"sendWhole":true}')).toBe(true);
    expect(asksForWholePhoto(409, '{"sendWhole":false}')).toBe(false);
    expect(asksForWholePhoto(409, "Already there.")).toBe(false);
    expect(asksForWholePhoto(201, '{"sendWhole":true}')).toBe(false);
  });
});

describe("originalOutcome", () => {
  it("is complete on 200 and gone on 404, so the stored photo is dropped either way", () => {
    expect(originalOutcome(200, '{"complete":true}')).toEqual({ kind: "complete" });
    expect(originalOutcome(404, "Not found")).toEqual({ kind: "gone" });
  });

  it("tries again when the original isn't there yet or the server is busy", () => {
    for (const status of [408, 409, 429, 500, 503]) {
      expect(originalOutcome(status, "The photo didn’t arrive.")).toEqual({ kind: "temporary", message: "The full-size copy didn’t arrive." });
    }
  });

  it("gives up on a refusal, with the server's words or a fallback", () => {
    expect(originalOutcome(413, "The photo is over 25 MB.")).toEqual({ kind: "turned-down", message: "The photo is over 25 MB." });
    expect(originalOutcome(415, "")).toEqual({ kind: "turned-down", message: "The server turned it down." });
  });
});
