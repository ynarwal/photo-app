// Keeps one event's face check in IndexedDB, so closing the page loses nothing. When the phone can't store it, every call quietly does nothing.

import { parseSaved, storeName, type SavedCheck } from "../_photos-im-in";

const STORE = "check";
const KEY = "check";

export type CheckStore = { read(): Promise<SavedCheck | null>; save(check: SavedCheck): void; forget(): Promise<void> };

export function createCheckStore(eventId: number): CheckStore {
  const name = storeName(eventId);
  let opened: Promise<IDBDatabase | null> | null = null;

  function open(): Promise<IDBDatabase | null> {
    opened ??= new Promise((resolve) => {
      try {
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return opened;
  }

  async function run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
    const db = await open();
    if (!db) return undefined;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, mode);
        const request = act(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = () => resolve(undefined);
        tx.onabort = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }

  return {
    async read() {
      return parseSaved(await run("readonly", (store) => store.get(KEY)));
    },
    // Copies the lists, so a later change to them is only stored by the next save.
    save(check) {
      const copy = { faces: [...check.faces], checked: [...check.checked], found: [...check.found] };
      void run("readwrite", (store) => store.put(copy, KEY));
    },
    async forget() {
      const db = await opened;
      db?.close();
      opened = null;
      await new Promise<void>((resolve) => {
        try {
          const request = indexedDB.deleteDatabase(name);
          request.onsuccess = () => resolve();
          request.onerror = () => resolve();
          request.onblocked = () => resolve();
        } catch {
          resolve();
        }
      });
    },
  };
}
