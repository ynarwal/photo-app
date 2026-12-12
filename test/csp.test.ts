import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, trusted } from "../src/html";

async function hashOf(code: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`;
}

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

  it("gives a hash to the app's own inline code and none to injected code", async () => {
    const own = trusted("document.title = 'ours'");
    const handler = trusted("this.classList.add('ours')");
    const page = `<script>${own}</script><script>steal()</script><img onerror="steal()"><img onload="${handler}">`;
    const csp = await contentSecurityPolicy(page);
    expect(csp).toContain(await hashOf(own));
    expect(csp).toContain(await hashOf(handler));
    expect(csp).not.toContain(await hashOf("steal()"));
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
  });

  it("lists every inline script on the landing and demo pages", async () => {
    for (const path of ["/", "/demo"]) {
      const res = await exports.default.fetch(`https://example.com${path}`);
      const page = await res.text();
      const csp = res.headers.get("content-security-policy") ?? "";
      const scripts = [...page.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
      expect(scripts.length, path).toBeGreaterThan(0);
      for (const code of scripts) expect(csp, path).toContain(await hashOf(code));
    }
  });
});
