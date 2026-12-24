import type { Prepared } from "../_prepare";
import { withinTime } from "../_within-time";
import { parseUnsent, UNSENT_VERSION, type StoredClip, type UnsentEntry } from "../_unsent";

const UNSENT_STORE = "unsent";
const LOOK_MS = 2000;

// Writes to one database wait for each other, so videos have their own and storing a big one never holds up a photo.
export type UnsentDatabase = "photo-app-unsent" | "photo-app-unsent-clips";

function openUnsentDb(name: UnsentDatabase): Promise<IDBDatabase | null> {
  const opened = new Promise<IDBDatabase | null>((resolve, reject) => {
    if (!window.indexedDB) {
      resolve(null);
      return;
    }
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(UNSENT_STORE, { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  // Some browsers throw here when storage is blocked, as in private browsing. Photos are still sent, just not kept over a reload.
  return opened.catch((error: unknown) => {
    console.warn("This browser can’t keep photos until they are sent.", error);
    return null;
  });
}

function isReadable(file: Blob): Promise<boolean> {
  return file.slice(0, 1).arrayBuffer().then(() => true, () => false);
}

export function createUnsentStore(token: string, name: UnsentDatabase) {
  const unsentDb = openUnsentDb(name);

  async function unsentRequest<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
    const db = await unsentDb;
    if (!db) return undefined;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(UNSENT_STORE, mode);
        const req = act(tx.objectStore(UNSENT_STORE));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => resolve(undefined);
        tx.onabort = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }

  function saveUnsent(file: File, album: string, sharesLocation: boolean): Promise<IDBValidKey | undefined> {
    return unsentRequest("readwrite", (s) => s.add({ v: UNSENT_VERSION, token, file, album, sharesLocation }));
  }

  // Keeps the copies with the file's record so a reload doesn't make them again. A removed record stays removed.
  function saveCopies(id: IDBValidKey, copies: { prepared: Prepared } | { clip: StoredClip }): void {
    void unsentRequest("readwrite", (s) => {
      const read = s.get(id);
      read.onsuccess = () => {
        if (read.result) s.put({ ...read.result, v: UNSENT_VERSION, ...copies });
      };
      return read;
    });
  }

  // The copies from an earlier try, so sending a photo again doesn't convert it again, which can take seconds.
  // Null when there are none, or when the browser can no longer read them.
  async function readCopies(id: IDBValidKey | undefined): Promise<Prepared | null> {
    if (id === undefined) return null;
    const prepared = parseUnsent(await unsentRequest<unknown>("readonly", (s) => s.get(id)))?.prepared ?? null;
    if (!prepared) return null;
    return (await isReadable(prepared.original)) ? prepared : null;
  }

  // A video whose stored copy went bad is prepared again from its file.
  async function withReadableCopy(entry: UnsentEntry): Promise<UnsentEntry> {
    const { clip, ...rest } = entry;
    return !clip?.copy || (await isReadable(clip.copy)) ? entry : rest;
  }

  async function forgetUnsent(id: IDBValidKey | undefined): Promise<void> {
    if (id === undefined) return;
    await unsentRequest("readwrite", (s) => s.delete(id));
  }

  // Only when the browser says so. One that can't look, or takes too long, may still have it.
  async function isForgotten(id: IDBValidKey): Promise<boolean> {
    const found = unsentRequest("readonly", (s) => s.count(id));
    return (await withinTime(found, LOOK_MS, "no answer").catch(() => undefined)) === 0;
  }

  async function readUnsent(): Promise<UnsentEntry[]> {
    const stored = (await unsentRequest<unknown[]>("readonly", (s) => s.getAll())) ?? [];
    const entries = stored.map(parseUnsent).filter((entry) => entry !== null);
    return Promise.all(entries.map(withReadableCopy));
  }

  return { saveUnsent, saveCopies, readCopies, forgetUnsent, isForgotten, readUnsent };
}
