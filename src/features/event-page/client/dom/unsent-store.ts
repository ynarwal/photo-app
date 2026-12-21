import type { Prepared } from "../_prepare";
import { parseUnsent, UNSENT_VERSION, type UnsentEntry } from "../_unsent";

const UNSENT_STORE = "unsent";

function openUnsentDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (!window.indexedDB) {
      resolve(null);
      return;
    }
    const req = indexedDB.open("photo-app-unsent", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(UNSENT_STORE, { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

export function createUnsentStore(token: string) {
  const unsentDb = openUnsentDb();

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

  // Keeps the copies with the photo's record so a reload doesn't make them again. A removed record stays removed.
  function saveCopies(id: IDBValidKey, prepared: Prepared): void {
    void unsentRequest("readwrite", (s) => {
      const read = s.get(id);
      read.onsuccess = () => {
        if (read.result) s.put({ ...read.result, v: UNSENT_VERSION, prepared });
      };
      return read;
    });
  }

  // The photo is in the event and only its original is left, so a reload sends just that.
  async function savePhotoId(id: IDBValidKey | undefined, photoId: string): Promise<void> {
    if (id === undefined) return;
    await unsentRequest("readwrite", (s) => {
      const read = s.get(id);
      read.onsuccess = () => {
        if (read.result) s.put({ ...read.result, photoId });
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
    const isReadable = await prepared.original.slice(0, 1).arrayBuffer().then(() => true, () => false);
    return isReadable ? prepared : null;
  }

  function forgetUnsent(id: IDBValidKey | undefined): void {
    if (id === undefined) return;
    void unsentRequest("readwrite", (s) => s.delete(id));
  }

  async function readUnsent(): Promise<UnsentEntry[]> {
    const stored = (await unsentRequest<unknown[]>("readonly", (s) => s.getAll())) ?? [];
    return stored.map(parseUnsent).filter((entry) => entry !== null);
  }

  return { saveUnsent, saveCopies, savePhotoId, readCopies, forgetUnsent, readUnsent };
}
