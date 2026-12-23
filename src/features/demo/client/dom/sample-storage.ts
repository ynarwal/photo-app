// A name kept in a cookie would go out with every later request.
export function keepNothing(): void {
  const items = new Map<string, string>();
  const memory = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
  Object.defineProperty(window, "localStorage", { value: memory });
  Object.defineProperty(window, "indexedDB", { value: undefined });
  Object.defineProperty(document, "cookie", { get: () => "", set: () => {} });
  // Going back to this page would otherwise show the photos again.
  addEventListener("pageshow", (event) => {
    if (event.persisted) location.reload();
  });
}
