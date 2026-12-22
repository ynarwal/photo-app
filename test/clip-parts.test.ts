import { expect, it } from "vitest";
import { PART_BYTES } from "../src/features/photo-files/clips/upload";
import { allParts, isStored, mayStartAgain, parseStarted, partOutcome, partsAtOnce, sendParts, type Part } from "../src/features/event-page/client/_clip-parts";

const MB = 1024 * 1024;
const SIZES = { original: 20 * MB, clip: 3 * MB };
const started = () => parseStarted(JSON.stringify({ id: "clip-1", partBytes: PART_BYTES }), SIZES);
const noWait = async () => {};

it("cuts both files into the server's part size, with a shorter last part", () => {
  const parts = allParts(started(), SIZES);
  expect(parts).toEqual([
    { file: "clip", number: 1, start: 0, end: 3 * MB },
    { file: "original", number: 1, start: 0, end: 8 * MB },
    { file: "original", number: 2, start: 8 * MB, end: 16 * MB },
    { file: "original", number: 3, start: 16 * MB, end: 20 * MB },
  ]);
});

it("has no parts for a copy that wasn't made", () => {
  const sizes = { original: PART_BYTES, clip: 0 };
  const upload = parseStarted(JSON.stringify({ id: "clip-1", partBytes: PART_BYTES }), sizes);
  expect(upload.etags).toEqual({ original: [null], clip: [] });
  expect(allParts(upload, sizes)).toEqual([{ file: "original", number: 1, start: 0, end: PART_BYTES }]);
});

it("remembers which parts the server has", () => {
  const upload = started();
  const [first, second] = allParts(upload, SIZES) as [Part, Part];
  upload.etags.clip[0] = "abc";
  expect([isStored(upload, first), isStored(upload, second)]).toEqual([true, false]);
});

it("won't start with an answer that doesn't say how to send the video", () => {
  for (const answer of [{ id: 1, partBytes: 5 }, { id: "a", partBytes: 0 }, { id: "a" }]) {
    expect(() => parseStarted(JSON.stringify(answer), SIZES)).toThrow("didn’t say how to send");
  }
});

it("tells apart a part that is stored, worth trying again, refused, or for a video the server forgot", () => {
  expect(partOutcome(200, '{"etag":"abc"}')).toEqual({ kind: "stored", etag: "abc" });
  expect(partOutcome(200, "<html>Sign in to the wifi</html>").kind).toBe("temporary");
  expect([500, 503, 408, 429].map((status) => partOutcome(status, "").kind)).toEqual(["temporary", "temporary", "temporary", "temporary"]);
  expect(partOutcome(404, "").kind).toBe("gone");
  expect(partOutcome(400, "Wrong size")).toEqual({ kind: "turned-down", message: "Wrong size" });
  expect(partOutcome(403, "")).toEqual({ kind: "turned-down", message: "The server turned it down." });
});

it("starts a lost video again once, then leaves it to the guest", () => {
  expect([1, 2, 3].map(mayStartAgain)).toEqual([true, false, false]);
});

it("sends three parts at once, or one while photos are going out", () => {
  expect(partsAtOnce(0)).toBe(3);
  expect(partsAtOnce(2)).toBe(1);
});

function sending(count: number, atOnce: number) {
  const parts: Part[] = Array.from({ length: count }, (_, i) => ({ file: "original", number: i + 1, start: i, end: i + 1 }));
  let running = 0;
  const seen = { most: 0, tries: [] as number[], waits: [] as number[] };
  const start = (answer: (part: Part, tryNumber: number) => void, canRetry: (error: unknown) => boolean = () => true) =>
    sendParts({
      parts,
      atOnce: () => atOnce,
      canRetry,
      wait: async (ms) => {
        seen.waits.push(ms);
      },
      send: async (part) => {
        running++;
        seen.most = Math.max(seen.most, running);
        seen.tries.push(part.number);
        await noWait();
        running--;
        answer(part, seen.tries.filter((number) => number === part.number).length);
      },
    });
  return { seen, start };
}

it("sends every part once, never more than the limit together", async () => {
  const { seen, start } = sending(7, 3);
  await start(() => {});
  expect(seen.tries).toEqual([1, 2, 3, 4, 5, 6, 7]);
  expect(seen.most).toBe(3);
});

it("tries only the failed part again, waiting longer each time", async () => {
  const { seen, start } = sending(4, 2);
  await start((part, tryNumber) => {
    if (part.number === 2 && tryNumber < 4) throw new Error("dropped");
  });
  expect(seen.tries.filter((number) => number === 2)).toHaveLength(4);
  expect(seen.tries.filter((number) => number !== 2).sort()).toEqual([1, 3, 4]);
  expect(seen.waits).toEqual([1000, 2000, 4000]);
});

it("gives up after four tries, starting no more parts but letting running ones finish", async () => {
  const { seen, start } = sending(9, 2);
  const stored: number[] = [];
  await expect(
    start((part) => {
      if (part.number === 1) throw new Error("dropped");
      stored.push(part.number);
    }),
  ).rejects.toThrow("dropped");
  expect(seen.tries.filter((number) => number === 1)).toHaveLength(4);
  expect(stored).toEqual(seen.tries.filter((number) => number !== 1));
  expect(stored.length).toBeLessThan(8);
});

it("doesn't try again when that can't help, and other parts stop waiting for another go", async () => {
  const { seen, start } = sending(3, 3);
  await expect(
    start(
      (part) => {
        throw new Error(part.number === 1 ? "refused" : "dropped");
      },
      (error) => error instanceof Error && error.message === "dropped",
    ),
  ).rejects.toThrow("refused");
  expect(seen.tries).toEqual([1, 2, 3]);
});

it("is done at once when nothing is left to send", async () => {
  await sending(0, 3).start(() => {});
});
