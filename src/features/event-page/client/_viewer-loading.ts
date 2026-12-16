// Which photos the viewer fetches, in what order and at what priority, and when it retries the centre one.

export type Priority = "high" | "low" | "auto";
export type Slot = "centre" | "prev" | "next" | "ahead" | "pressed";
export type PhotoFetch = { slot: Slot; id: string; priority: Priority };

export type Around = {
  centre: string;
  before: string | null;
  after: string | null;
  beyondBefore: string | null;
  beyondAfter: string | null;
  isGoingBack: boolean;
};

export type Retry = { retriesLeft: number; waitMs: number } | "give up";

export const DISPLAY_RETRIES = 1;
export const DISPLAY_RETRY_MS = 2000;
const DISPLAY_COPY_PX = 1600;

export function slideFetch(slot: "prev" | "next", id: string): PhotoFetch {
  return { slot, id, priority: "low" };
}

// The centre photo goes first and alone at high priority, so neighbours a guest may never open don't compete with it.
export function photosToFetch(around: Around): PhotoFetch[] {
  const fetches: PhotoFetch[] = [{ slot: "centre", id: around.centre, priority: "high" }];
  if (around.before) fetches.push(slideFetch("prev", around.before));
  if (around.after) fetches.push(slideFetch("next", around.after));
  const ahead = around.isGoingBack ? around.beyondBefore : around.beyondAfter;
  if (ahead) fetches.push({ slot: "ahead", id: ahead, priority: "low" });
  return fetches;
}

// Started as the finger lands on a tile, about 100 ms before the click opens it.
export function pressedFetch(id: string): PhotoFetch {
  return { slot: "pressed", id, priority: "auto" };
}

// A failed display copy is tried again after a wait, or sooner when the phone comes back online.
export function retryAfterFailure(retriesLeft: number): Retry {
  if (retriesLeft <= 0) return "give up";
  return { retriesLeft: retriesLeft - 1, waitMs: DISPLAY_RETRY_MS };
}

export type Screen = { isCoarsePointer: boolean; width: number; height: number; pixelRatio: number };

// Phones (coarse pointer) keep the display copy; pinch-zoom already fetches the original there.
export function needsFullSize(screen: Screen): boolean {
  if (screen.isCoarsePointer) return false;
  const longSide = Math.max(screen.width, screen.height) * screen.pixelRatio;
  return longSide > DISPLAY_COPY_PX;
}
