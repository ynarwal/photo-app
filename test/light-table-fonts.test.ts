import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  ALBERT_FONT_FACE,
  ALBERT_FONT_STACK,
  ALUMNI_FONT_FACE,
  ALUMNI_FONT_STACK,
  JETBRAINS_MONO_FONT_FACE,
  JETBRAINS_MONO_FONT_STACK,
} from "../src/fonts";

const ORIGIN = "https://example.com";
// Git blob hashes of the files in fonts/ (`git hash-object fonts/<file>`), so the served bytes must match them exactly.
const FONTS = [
  { path: "/fonts/alumni-sans-variable.woff2", bytes: 22_356, blob: "3057bb03449dba4f083b03712ab9175e8f65c94e" },
  { path: "/fonts/albert-sans-variable.woff2", bytes: 32_008, blob: "f25b2a3d01108e3d0bc73575b3d9d3c5dbc3980f" },
  { path: "/fonts/jetbrains-mono-500.woff2", bytes: 21_876, blob: "a43f1c3be63484024f6e4af7e4bd0bd912fc7bb8" },
];

async function gitBlobHash(bytes: Uint8Array): Promise<string> {
  const header = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const blob = new Uint8Array(header.length + bytes.length);
  blob.set(header);
  blob.set(bytes, header.length);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-1", blob));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

describe("the light table fonts", () => {
  for (const font of FONTS) {
    it(`serves ${font.path} byte for byte as a cached WOFF2 file`, async () => {
      const res = await exports.default.fetch(`${ORIGIN}${font.path}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("font/woff2");
      expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      const bytes = new Uint8Array(await res.arrayBuffer());
      expect(bytes.length).toBe(font.bytes);
      expect(await gitBlobHash(bytes)).toBe(font.blob);
    });
  }

  it("declares each face with font-display swap", () => {
    expect(ALUMNI_FONT_FACE).toBe(
      '@font-face { font-family: "Alumni Sans"; src: url("/fonts/alumni-sans-variable.woff2") format("woff2"); font-weight: 100 900; font-style: normal; font-display: swap; }',
    );
    expect(ALBERT_FONT_FACE).toBe(
      '@font-face { font-family: "Albert Sans"; src: url("/fonts/albert-sans-variable.woff2") format("woff2"); font-weight: 100 900; font-style: normal; font-display: swap; }',
    );
    expect(JETBRAINS_MONO_FONT_FACE).toBe(
      '@font-face { font-family: "JetBrains Mono"; src: url("/fonts/jetbrains-mono-500.woff2") format("woff2"); font-weight: 500; font-style: normal; font-display: swap; }',
    );
  });

  it("uses the stacks DESIGN.md names", () => {
    expect(ALUMNI_FONT_STACK).toBe('"Alumni Sans", "Albert Sans", ui-sans-serif, system-ui, sans-serif');
    expect(ALBERT_FONT_STACK).toBe('"Albert Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif');
    expect(JETBRAINS_MONO_FONT_STACK).toBe('"JetBrains Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace');
  });

  it("keeps the old fonts served", async () => {
    for (const path of ["/fonts/wrapper-800.woff2", "/fonts/geist-variable.woff2", "/fonts/geist-mono-500.woff2"]) {
      const res = await exports.default.fetch(`${ORIGIN}${path}`);
      expect(res.status, path).toBe(200);
      expect(res.headers.get("content-type"), path).toBe("font/woff2");
      await res.arrayBuffer();
    }
  });
});
