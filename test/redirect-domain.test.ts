import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { SHARE_ORIGIN } from "../src/core/html";

const REDIRECTED = "http://redirect.localhost";
const PAGE_VISIT = { accept: "text/html,application/xhtml+xml,*/*;q=0.8" };
const LINK = `/e/${"a".repeat(32)}?from=qr`;

const visit = (url: string, init: RequestInit = {}) => exports.default.fetch(url, { redirect: "manual", ...init });

describe("the second address that sends visitors to the site", () => {
  it("sends a first visit to the same page on the site", async () => {
    const res = await visit(`${REDIRECTED}${LINK}`, { headers: PAGE_VISIT });
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`${SHARE_ORIGIN}${LINK}`);
  });

  it("never lets a browser remember the redirect", async () => {
    const res = await visit(`${REDIRECTED}/`, { headers: PAGE_VISIT });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("can't be made to send anyone to another site", async () => {
    const res = await visit(`${REDIRECTED}//evil.example/login`, { headers: PAGE_VISIT });
    expect(new URL(res.headers.get("location") ?? "").origin).toBe(SHARE_ORIGIN);
  });

  it("keeps someone who has used this address before where they are", async () => {
    const res = await visit(`${REDIRECTED}/`, { headers: { ...PAGE_VISIT, cookie: "guest_name=Ana" } });
    expect(res.status).toBe(200);
  });

  it("answers scripts, images and health checks itself", async () => {
    const res = await visit(`${REDIRECTED}/health`, { headers: { accept: "*/*" } });
    expect(res.status).toBe(200);
  });

  it("never redirects a post, so uploads and Stripe's webhook still arrive", async () => {
    const res = await visit(`${REDIRECTED}/stripe/webhook`, { method: "POST", headers: PAGE_VISIT, body: "{}" });
    expect(res.headers.get("location")).toBeNull();
  });

  it("leaves the site's own address alone", async () => {
    const res = await visit(`${SHARE_ORIGIN}/`, { headers: PAGE_VISIT });
    expect(res.status).toBe(200);
  });
});
