import { describe, expect, it } from "vitest";
import { readStored, writeStored } from "../src/features/event-page/client/_stored";

const PAGE_CLIENT_FILES = import.meta.glob<string>("../src/features/event-page/client/**/*.ts", { query: "?raw", import: "default", eager: true });

const blockedStore = () => {
  throw new DOMException("The operation is insecure.", "SecurityError");
};
const failingStore = () => ({
  getItem: () => {
    throw new DOMException("The operation is insecure.", "SecurityError");
  },
  setItem: () => {
    throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
  },
});

function memoryStore() {
  const items = new Map<string, string>();
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value) };
}

describe("the guest page's storage", () => {
  it("reads back what it wrote", () => {
    const store = memoryStore();
    writeStored(() => store, "guest-name", "Cleo");
    expect(readStored(() => store, "guest-name")).toBe("Cleo");
    expect(readStored(() => store, "other")).toBeNull();
  });

  it("reads nothing and writes nothing, without throwing, when the browser blocks storage", () => {
    expect(readStored(blockedStore, "guest-name")).toBeNull();
    expect(() => writeStored(blockedStore, "guest-name", "Cleo")).not.toThrow();
    expect(readStored(failingStore, "guest-name")).toBeNull();
    expect(() => writeStored(failingStore, "guest-name", "Cleo")).not.toThrow();
  });

  it("is the only way the guest page's scripts touch storage, so a blocked one can't stop the page", () => {
    const unguarded = Object.entries(PAGE_CLIENT_FILES)
      .filter(([, source]) => /\b(localStorage|sessionStorage)\.(getItem|setItem|removeItem)\(/.test(source))
      .map(([path]) => path);
    expect(unguarded).toEqual([]);
  });
});
