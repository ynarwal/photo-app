import { describe, expect, it, vi } from "vitest";
import { createHeicLoader } from "../src/features/event-page/client/_heic-loader";
import { ConverterMissing } from "../src/features/event-page/client/_prepare";

const URL = "/assets/heic.0123.js";
const CONVERTER = { decodeHeic: async () => ({}) };

function networkThatRemembersFailures() {
  const asked: string[] = [];
  const broken = new Set<string>();
  const network = { isUp: true };
  const load = createHeicLoader(async (url) => {
    asked.push(url);
    if (!network.isUp) broken.add(url);
    if (broken.has(url)) throw new TypeError("Failed to fetch dynamically imported module");
    return CONVERTER;
  });
  return { asked, network, load };
}

describe("createHeicLoader", () => {
  it("asks for the plain address, and keeps to it while it works", async () => {
    const { asked, load } = networkThatRemembersFailures();
    expect(await load(URL)).toBe(CONVERTER);
    await load(URL);
    expect(asked).toEqual([URL, URL]);
  });

  it("says the converter is missing when the download fails, then downloads it from a new address", async () => {
    const { asked, network, load } = networkThatRemembersFailures();
    network.isUp = false;
    await expect(load(URL)).rejects.toBeInstanceOf(ConverterMissing);
    await expect(load(URL)).rejects.toBeInstanceOf(ConverterMissing);
    network.isUp = true;
    expect(await load(URL)).toBe(CONVERTER);
    await load(URL);
    expect(asked).toEqual([URL, `${URL}?try=1`, `${URL}?try=2`, `${URL}?try=2`]);
  });

  it("passes on any other error, so a browser that can't run the converter doesn't try for ever", async () => {
    const error = new SyntaxError("Unexpected token");
    const load = createHeicLoader(async () => {
      throw error;
    });
    await expect(load(URL)).rejects.toBe(error);
  });

  it("says the converter is missing when the download never finishes, then downloads it from a new address", async () => {
    vi.useFakeTimers();
    try {
      const asked: string[] = [];
      const load = createHeicLoader((url) => {
        asked.push(url);
        return url === URL ? new Promise(() => {}) : Promise.resolve(CONVERTER);
      });
      let failure: unknown = "still waiting";
      load(URL).catch((err: unknown) => { failure = err; });
      await vi.advanceTimersByTimeAsync(2 * 60_000);
      expect(failure).toBeInstanceOf(ConverterMissing);
      expect(await load(URL)).toBe(CONVERTER);
      expect(asked).toEqual([URL, `${URL}?try=1`]);
    } finally {
      vi.useRealTimers();
    }
  });
});
