import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const FONTS = [
  { path: "/fonts/geist-variable.woff2", minBytes: 60_000, maxBytes: 80_000 },
  { path: "/fonts/geist-mono-500.woff2", minBytes: 45_000, maxBytes: 60_000 },
];

describe("the Geist fonts", () => {
  for (const font of FONTS) {
    it(`serves ${font.path} from our own origin as a cached WOFF2 file`, async () => {
      const res = await exports.default.fetch(`${ORIGIN}${font.path}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("font/woff2");
      expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      const bytes = new Uint8Array(await res.arrayBuffer());
      expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("wOF2");
      expect(bytes.length).toBeGreaterThan(font.minBytes);
      expect(bytes.length).toBeLessThan(font.maxBytes);
    });
  }
});
