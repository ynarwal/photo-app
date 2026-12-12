import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "../src/html";

describe("content security policy", () => {
  it("is sent on the landing, login and not-found pages", async () => {
    for (const path of ["/", "/login", "/nowhere"]) {
      const res = await exports.default.fetch(`https://example.com${path}`);
      await res.text();
      const csp = res.headers.get("content-security-policy") ?? "";
      expect(csp, path).toContain("default-src 'self'");
      expect(csp, path).toContain("img-src 'self' blob: data:");
      expect(csp, path).toContain("media-src 'self' blob:");
    }
  });

  it("allows inline snippets only by hash", async () => {
    const page = `<style>a{}</style><script>alert(1)</script><script src="/x.js"></script><img onload="go('a')">`;
    const csp = await contentSecurityPolicy(page);
    expect(csp.match(/script-src 'self'[^;]*/)?.[0].match(/sha256-/g)).toHaveLength(1);
    expect(csp.match(/style-src 'self'[^;]*/)?.[0]).toContain("sha256-");
    expect(csp.match(/script-src-attr[^;]*/)?.[0]).toContain("sha256-");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
  });
});
