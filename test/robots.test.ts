import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("robots.txt", () => {
  it("allows only the public pages and the files they load, and disallows the rest", async () => {
    const res = await exports.default.fetch("https://example.com/robots.txt");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    const lines = (await res.text()).split("\n").filter(Boolean);
    expect(lines).toEqual([
      "User-agent: *",
      "Allow: /$",
      "Allow: /demo$",
      "Allow: /privacy$",
      "Allow: /terms$",
      "Allow: /weddings$",
      "Allow: /birthdays$",
      "Allow: /races$",
      "Allow: /conferences$",
      "Allow: /trips$",
      "Allow: /work-events$",
      "Allow: /street-parties$",
      "Allow: /pricing$",
      "Allow: /gift$",
      "Allow: /organisers$",
      "Allow: /feedback$",
      "Allow: /assets/",
      "Allow: /fonts/",
      "Allow: /icon.svg$",
      "Allow: /icon-180.png$",
      "Allow: /preview.png$",
      "Disallow: /",
    ]);
  });
});
