// Sends a video in parts: which parts are left, how many go at once, and what each answer means.

export type ClipFile = "original" | "clip";
export type ClipSizes = Record<ClipFile, number>;
export type StartedClip = { id: string; partBytes: number; etags: Record<ClipFile, (string | null)[]> };
export type Part = { file: ClipFile; number: number; start: number; end: number };

export type PartOutcome = { kind: "stored"; etag: string } | { kind: "gone" } | { kind: "temporary"; message: string } | { kind: "turned-down"; message: string };

// The server forgets an unfinished video after an hour, and then it has to start again.
export class ClipGone extends Error {}

// Starting again sends every part again, so a video that keeps getting lost mustn't use up a guest's data.
const MOST_TIMES_LOST = 2;

export function mayStartAgain(timesLost: number): boolean {
  return timesLost < MOST_TIMES_LOST;
}

const FILES: ClipFile[] = ["clip", "original"];
const MOST_AT_ONCE = 3;
const PART_RETRY_MS = [1000, 2000, 4000];
const BUSY: PartOutcome = { kind: "temporary", message: "The server was busy." };

export function parseStarted(text: string, sizes: ClipSizes): StartedClip {
  const { id, partBytes } = JSON.parse(text);
  if (typeof id !== "string" || !Number.isInteger(partBytes) || partBytes <= 0) throw new Error("The server didn’t say how to send the video.");
  const noneSent = (bytes: number): null[] => new Array(Math.ceil(bytes / partBytes)).fill(null);
  return { id, partBytes, etags: { original: noneSent(sizes.original), clip: noneSent(sizes.clip) } };
}

export function allParts({ partBytes, etags }: StartedClip, sizes: ClipSizes): Part[] {
  return FILES.flatMap((file) => etags[file].map((_, i) => ({ file, number: i + 1, start: i * partBytes, end: Math.min(sizes[file], (i + 1) * partBytes) })));
}

export function isStored({ etags }: StartedClip, { file, number }: Part): boolean {
  return typeof etags[file][number - 1] === "string";
}

export function partOutcome(status: number, text: string): PartOutcome {
  // A venue's wifi sign-in page also answers 200, with no etag in it.
  if (status === 200) {
    const etag = /^\{"etag":"([^"]+)"\}$/.exec(text)?.[1];
    return etag === undefined ? BUSY : { kind: "stored", etag };
  }
  if (status === 404) return { kind: "gone" };
  const isTemporary = status >= 500 || status === 408 || status === 429;
  return isTemporary ? BUSY : { kind: "turned-down", message: text || "The server turned it down." };
}

// A video leaves room for photos going out at the same time.
export function partsAtOnce(photosSending: number): number {
  return photosSending > 0 ? 1 : MOST_AT_ONCE;
}

type Sending = {
  parts: Part[];
  send(part: Part): Promise<void>;
  atOnce(): number;
  canRetry(error: unknown): boolean;
  wait(ms: number): Promise<unknown>;
};

// Each part is tried again by itself. Once one has failed for good no more start, and the rest finish first so none is sent twice.
export function sendParts({ parts, send, atOnce, canRetry, wait }: Sending): Promise<void> {
  const waiting = [...parts];
  let running = 0;
  const failures: unknown[] = [];

  async function sendWithRetries(part: Part): Promise<void> {
    for (const delay of PART_RETRY_MS) {
      try {
        return await send(part);
      } catch (error) {
        if (failures.length > 0 || !canRetry(error)) throw error;
      }
      await wait(delay);
      if (failures.length > 0) throw failures[0];
    }
    return send(part);
  }

  return new Promise((resolve, reject) => {
    function startNext(): void {
      while (failures.length === 0 && waiting.length > 0 && running < atOnce()) {
        const part = waiting.shift();
        if (!part) return;
        running++;
        void sendWithRetries(part)
          .catch((error: unknown) => {
            failures.push(error);
          })
          .then(() => {
            running--;
            startNext();
          });
      }
      if (running > 0) return;
      if (failures.length > 0) reject(failures[0]);
      else resolve();
    }
    startNext();
  });
}
