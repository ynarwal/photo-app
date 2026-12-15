import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, trusted } from "../src/core/html";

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
      expect(csp, path).toContain("connect-src 'self' blob:");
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

  it("allows a registered handler even when the page has no element using it yet", async () => {
    const handler = trusted("this.classList.add('later')");
    const csp = await contentSecurityPolicy("<p>no tiles yet</p>");
    expect(csp).toContain(await hashOf(handler));
  });

  it("gives a hash to the skip link's inline handler on the event page", async () => {
    const res = await exports.default.fetch("https://example.com/demo");
    const page = await res.text();
    const csp = res.headers.get("content-security-policy") ?? "";
    const handler = page.match(/id="skip-link"[^>]*onclick="([^"]*)"/)?.[1];
    expect(handler).toBeDefined();
    const code = handler!.replaceAll("&#39;", "'").replaceAll("&#x27;", "'").replaceAll("&amp;", "&");
    expect(csp).toContain(await hashOf(code));
  });

  it("lists every inline script on the landing and demo pages", async () => {
    for (const path of ["/", "/demo"]) {
      const res = await exports.default.fetch(`https://example.com${path}`);
      const page = await res.text();
      const csp = res.headers.get("content-security-policy") ?? "";
      const scripts = [...page.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1] ?? "");
      expect(scripts.length, path).toBeGreaterThan(0);
      for (const code of scripts) expect(csp, path).toContain(await hashOf(code));
    }
  });
});
