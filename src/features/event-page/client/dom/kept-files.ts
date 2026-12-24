import type { Prepared } from "../_prepare";
import type { Item } from "./unsent-item";
import { createUnsentStore } from "./unsent-store";

// Photos and videos the phone keeps until they are sent, so they survive a reload.
export function createKeptFiles(token: string, unsent: Item[]) {
  const photoStore = createUnsentStore(token, "photo-app-unsent");
  const clipStore = createUnsentStore(token, "photo-app-unsent-clips");
  const storeOf = (item: Item) => (item.clip ? clipStore : photoStore);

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
    storeOf(item).forgetUnsent(item.id);
  }

  async function copiesOf(item: Item): Promise<Prepared | null> {
    return photoStore.readCopies(item.id);
  }

  async function readKept() {
    const stored = await Promise.all([photoStore.readUnsent(), clipStore.readUnsent()]);
    return stored.flat().filter((entry) => entry.token === token);
  }

  return { keep, keepCopies, forget, copiesOf, readKept };
}
