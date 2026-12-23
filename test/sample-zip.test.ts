import { describe, expect, it } from "vitest";
import { crc32 as nativeCrc32 } from "../src/core/zip";
import { crc32, sampleFileName, zipAsk, zipBlob } from "../src/features/demo/client/_sample-zip";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("the zip the sample makes in the page", () => {
  it("has the same checksum as the server's zips, whole or in pieces", () => {
    const data = Uint8Array.from({ length: 5000 }, (_, i) => (i * 31) & 0xff);
    expect(crc32(0, bytes("123456789"))).toBe(0xcbf43926);
    expect(crc32(0, data)).toBe(nativeCrc32(0, data));
    expect(crc32(crc32(0, data.slice(0, 1234)), data.slice(1234))).toBe(nativeCrc32(0, data));
  });

  it("holds every file it was given", async () => {
    const files = { "a.jpg": "first", "b.svg": "second" };
    const blob = await zipBlob(Object.entries(files).map(([name, text]) => ({ name, time: 0, open: async () => new Blob([text]).stream() })));
    expect(blob.type).toBe("application/zip");
    const zip = new TextDecoder("latin1").decode(await blob.arrayBuffer());
    expect([...zip.matchAll(/PK\x03\x04/g)]).toHaveLength(2);
    for (const [name, text] of Object.entries(files)) expect(zip).toContain(name + text);
  });

  it("answers only the links to this sample's zip", () => {
    const ask = (path: string) => zipAsk(new URL(path, "https://example.com"), "demo/trip");
    expect(ask("/e/demo/trip/photos.zip")).toEqual({ ids: null });
    expect(ask("/e/demo/trip/photos.zip?ids=a,b")).toEqual({ ids: ["a", "b"] });
    for (const path of ["/e/demo/photos.zip", "/", "/e/demo/trip/photos/a/original"]) expect(ask(path)).toBeNull();
  });

  it("names a sample photo after its guest and its kind of file", () => {
    expect(sampleFileName("Nana Rose", "0000-000000000004", "image/svg+xml")).toBe("nana-rose-04.svg");
    expect(sampleFileName("Leo", "0000-000000000012", "image/jpeg")).toBe("leo-12.jpg");
  });
});
