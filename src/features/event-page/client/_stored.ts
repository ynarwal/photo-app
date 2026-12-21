type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

// The getter runs inside the try: with storage blocked, even reading `localStorage` throws.
export function readStored(store: () => KeyValueStore, key: string): string | null {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(store: () => KeyValueStore, key: string, value: string): void {
  try {
    store().setItem(key, value);
  } catch {}
}
