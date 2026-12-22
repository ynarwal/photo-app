// Gets the next photos ready while others are sending: makes their copies, and asks whether the event already has them.
import { ConverterMissing, type Prepared } from "./_prepare";
import type { Saved } from "./dom/photo-details";

export type Readiness = {
  prepared: Prepared | null;
  prepareFailure: "unreadable" | "no converter" | null;
  knownCheck: "not asked" | "asking" | "answered";
  known: Saved | null;
};
type Queued = Readiness & { state: string; clip?: object | null };

export const NOT_READY: Readiness = { prepared: null, prepareFailure: null, knownCheck: "not asked", known: null };

const MAX_PREPARED_WAITING = 2;

type Options<Item> = {
  unsent: Item[];
  makeCopies(item: Item): Promise<Prepared>;
  findKnown(item: Item, original: Blob): Promise<Saved | null>;
  onPrepared(item: Item, prepared: Prepared): void;
  onUnreadable(item: Item): void;
  isOnline(): boolean;
  onChange(): void;
};

export function isReady(item: Readiness): boolean {
  return item.prepareFailure !== null || (item.prepared !== null && item.knownCheck === "answered");
}

// Videos wait in the same list but get ready in their own lane.
function isQueued({ state, clip }: Queued): boolean {
  return !clip && (state === "waiting" || state === "saving");
}

export function createReadyPhotos<Item extends Queued>({ unsent, makeCopies, findKnown, onPrepared, onUnreadable, isOnline, onChange }: Options<Item>): () => void {
  let isPreparing = false;

  // One photo at a time, and never more than two prepared photos waiting for their upload.
  function fillPrepared(): void {
    if (isPreparing) return;
    const readyCount = unsent.filter((i) => i.prepared && isQueued(i)).length;
    if (readyCount >= MAX_PREPARED_WAITING) return;
    const next = unsent.find((i) => isQueued(i) && !i.prepared && !i.prepareFailure);
    if (!next) return;
    isPreparing = true;
    void prepareNext(next).then(() => {
      isPreparing = false;
      onChange();
    });
  }

  async function prepareNext(item: Item): Promise<void> {
    try {
      item.prepared = await makeCopies(item);
    } catch (err) {
      item.prepareFailure = err instanceof ConverterMissing ? "no converter" : "unreadable";
      onUnreadable(item);
      return;
    }
    onPrepared(item, item.prepared);
  }

  function askAboutNext(): void {
    if (!isOnline()) return;
    const next = unsent.filter((i) => isQueued(i) && i.prepared).slice(0, MAX_PREPARED_WAITING);
    for (const item of next) {
      if (item.prepared && item.knownCheck === "not asked") void askIfKnown(item, item.prepared.original);
    }
  }

  async function askIfKnown(item: Item, original: Blob): Promise<void> {
    item.knownCheck = "asking";
    item.known = await findKnown(item, original);
    item.knownCheck = isOnline() ? "answered" : "not asked";
    onChange();
  }

  return () => {
    fillPrepared();
    askAboutNext();
  };
}
