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
      "https://photos.example.org/weddings",
      "https://photos.example.org/birthdays",
      "https://photos.example.org/races",
      "https://photos.example.org/conferences",
      "https://photos.example.org/trips",
      "https://photos.example.org/work-events",
      "https://photos.example.org/street-parties",
      "https://photos.example.org/pricing",
      "https://photos.example.org/gift",
      "https://photos.example.org/organisers",
      "https://photos.example.org/feedback",
    ]);
    expect(xml).not.toContain("/e/");
  });
});
