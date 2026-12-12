import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("sitemap.xml", () => {
  it("lists only the public pages with absolute URLs from the request origin", async () => {
    const res = await exports.default.fetch("https://photos.example.org/sitemap.xml");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("xml");
    const xml = await res.text();
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toMatch(/<urlset [^>]*>.*<\/urlset>\s*$/s);
    const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toEqual([
      "https://photos.example.org/",
      "https://photos.example.org/demo",
      "https://photos.example.org/privacy",
      "https://photos.example.org/terms",
    ]);
    expect(xml).not.toContain("/e/");
  });
});
