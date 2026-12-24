import type { Prepared } from "../_prepare";
import type { Item } from "./unsent-item";
import { tryLock, waitForLock } from "./tab-lock";
import { createUnsentStore } from "./unsent-store";
import { goneElsewhere } from "./watched-request";

const PHOTO_WAIT_MS = 30_000;
const CLIP_WAIT_MS = 5 * 60_000;

// Photos and videos the phone keeps until they are sent, so they survive a reload.
export function createKeptFiles(token: string, unsent: Item[]) {
  const photoStore = createUnsentStore(token, "photo-app-unsent");
  const clipStore = createUnsentStore(token, "photo-app-unsent-clips");
  const storeOf = (item: Item) => (item.clip ? clipStore : photoStore);
  const lockOf = (item: Item) => `unsent-${item.clip ? "clip" : "photo"}-${String(item.id)}`;
  const claims = new Map<Item, () => void>();

  // Sending never waits for this: it can take a while, and a phone short of space may refuse or never answer.
  async function keep(item: Item): Promise<void> {
    item.id = await storeOf(item).saveUnsent(item.file, item.album, item.sharesLocation);
    const isRefusedClip = item.clip !== null && item.final;
    const isStillNeeded = unsent.includes(item) && !isRefusedClip;
    if (isStillNeeded) keepCopies(item);
    else forget(item);
  }

  function keepCopies({ id, clip, prepared }: Item): void {
    if (id === undefined) return;
    if (prepared) photoStore.saveCopies(id, { prepared });
    if (clip?.checked && clip.isCopyDone) clipStore.saveCopies(id, { clip: { checked: clip.checked, copy: clip.copy } });
  }

  function forget(item: Item): void {
    const { id } = item;
    item.id = undefined;
    void storeOf(item).forgetUnsent(id).then(() => release(item));
  }

  // Every open tab has the same kept files, so each one is claimed before it is sent. Throws when another tab sent it or removed it.
  async function claim(item: Item): Promise<void> {
    if (item.id === undefined) return;
    claims.set(item, await waitForLock(lockOf(item), item.clip ? CLIP_WAIT_MS : PHOTO_WAIT_MS));
    if (!(await isGone(item))) return;
    release(item);
    throw goneElsewhere();
  }

  async function claimToRemove(item: Item): Promise<"claimed" | "being sent" | "gone"> {
    if (item.id === undefined) return "claimed";
    const releaseIt = await tryLock(lockOf(item));
    if (!releaseIt) return "being sent";
    claims.set(item, releaseIt);
    return (await isGone(item)) ? "gone" : "claimed";
  }

  function release(item: Item): void {
    claims.get(item)?.();
    claims.delete(item);
  }

  async function isGone(item: Item): Promise<boolean> {
    return item.id !== undefined && storeOf(item).isForgotten(item.id);
  }

  async function copiesOf(item: Item): Promise<Prepared | null> {
    return photoStore.readCopies(item.id);
  }

  async function readKept() {
    const stored = await Promise.all([photoStore.readUnsent(), clipStore.readUnsent()]);
    return stored.flat().filter((entry) => entry.token === token);
  }

  return { keep, keepCopies, forget, claim, claimToRemove, release, isGone, copiesOf, readKept };
}
