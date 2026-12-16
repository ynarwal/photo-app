import type { Prepared } from "../_prepare";

type StoredEntry = { id: IDBValidKey; token: string; file: File; album: string; prepared?: Prepared };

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

  function saveUnsent(file: File, album: string): Promise<IDBValidKey | undefined> {
    return unsentRequest("readwrite", (s) => s.add({ token, file, album }));
  }

  // Keeps the copies with the photo's record so a reload doesn't make them again. A removed record stays removed.
  function saveCopies(id: IDBValidKey, prepared: Prepared): void {
    void unsentRequest("readwrite", (s) => {
      const read = s.get(id);
      read.onsuccess = () => {
        if (read.result) s.put({ ...read.result, prepared });
      };
      return read;
    });
  }

  function forgetUnsent(id: IDBValidKey | undefined): void {
    if (id === undefined) return;
    void unsentRequest("readwrite", (s) => s.delete(id));
  }

  async function readUnsent(): Promise<StoredEntry[]> {
    return (await unsentRequest<StoredEntry[]>("readonly", (s) => s.getAll())) ?? [];
  }

  return { saveUnsent, saveCopies, forgetUnsent, readUnsent };
}
