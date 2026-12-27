import type { Prepared } from "../_prepare";
import type { Item } from "./unsent-item";
import { createUnsentStore } from "./unsent-store";

// Photos the phone keeps until they are sent, so they survive a reload.
export function createKeptFiles(token: string, unsent: Item[]) {
  const store = createUnsentStore(token);

  // Sending never waits for this: it can take a while, and a phone short of space may refuse or never answer.
  async function keep(item: Item): Promise<void> {
    item.id = await store.saveUnsent(item.file, item.album, item.sharesLocation);
    if (unsent.includes(item)) keepCopies(item);
    else forget(item);
  }

  function keepCopies({ id, prepared }: Item): void {
    if (id !== undefined && prepared) store.saveCopies(id, prepared);
  }

  function forget(item: Item): void {
    store.forgetUnsent(item.id);
  }

  async function copiesOf(item: Item): Promise<Prepared | null> {
    return store.readCopies(item.id);
  }

  async function readKept() {
    return (await store.readUnsent()).filter((entry) => entry.token === token);
  }

  return { keep, keepCopies, forget, copiesOf, readKept };
}
