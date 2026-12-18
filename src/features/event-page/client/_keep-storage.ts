type StorageLike = { persist?(): Promise<boolean> } | undefined;

// Returns a function that asks the browser, once, not to clear the photos waiting on this device.
export function createStorageKeeper(storage: StorageLike): () => void {
  let hasAsked = false;
  return () => {
    if (hasAsked || !storage?.persist) return;
    hasAsked = true;
    void storage.persist().catch(() => {});
  };
}
