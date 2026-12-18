import { textWithCss } from "./stylesheet";
import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "9e".repeat(16);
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

  it("declares the new faces and sets the body in Albert Sans", async () => {
    const page = await textWithCss(await exports.default.fetch(`${ORIGIN}/login`));
    expect(page).toContain('@font-face { font-family: "Albert Sans"; src: url("/fonts/albert-sans-variable.woff2") format("woff2");');
    expect(page).toContain('@font-face { font-family: "JetBrains Mono"; src: url("/fonts/jetbrains-mono-500.woff2") format("woff2");');
    expect(page).toMatch(/^body \{ font: 400 15px\/1\.5 var\(--font\); letter-spacing: -0\.006em;/m);
    const stack = page.match(/--font: ([^;]+);/)![1]!;
    expect(stack.split(",")[0]!.trim()).toBe('"Albert Sans"');
    const mono = page.match(/--mono: ([^;]+);/)![1]!;
    expect(mono.split(",")[0]!.trim()).toBe('"JetBrains Mono"');
  });

  it("preloads Albert Sans but not JetBrains Mono on the guest page", async () => {
    await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at, reveal_mode) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind("geist@example.com", "Geist party", "2026-06-01", TOKEN, Date.now(), "now")
      .run();
    const html = await (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`)).text();
    expect(html).toContain('<link rel="preload" href="/fonts/albert-sans-variable.woff2" as="font" type="font/woff2" crossorigin>');
    expect(html).not.toContain('rel="preload" href="/fonts/jetbrains-mono-500.woff2"');
  });
});
