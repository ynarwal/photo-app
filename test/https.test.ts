import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { httpsAddressFor } from "../src/core/https";

const EVENT_LINK = `/e/${"a".repeat(32)}?from=qr`;
const visit = (url: string, init: RequestInit = {}) => exports.default.fetch(url, { redirect: "manual", ...init });

describe("plain HTTP visits", () => {
  it("go to the same page over HTTPS", async () => {
    const res = await visit(`http://photos.example.org${EVENT_LINK}`);
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`https://photos.example.org${EVENT_LINK}`);
  });

  it("answer HEAD the same way", async () => {
    const res = await visit("http://photos.example.org/pricing", { method: "HEAD" });
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://photos.example.org/pricing");
  });

  it("stay on the address they came to, whatever the path says", async () => {
    const res = await visit("http://photos.example.org//evil.example/login");
    expect(new URL(res.headers.get("location") ?? "").host).toBe("photos.example.org");
  });

  it("are not redirected when they send something", () => {
    expect(httpsAddressFor(new Request("http://photos.example.org/stripe/webhook", { method: "POST", body: "{}" }))).toBeNull();
  });

  it("are left alone on a development machine", () => {
    for (const host of ["localhost:8787", "acme.localhost:8787", "acme.test", "127.0.0.1:8787", "192.168.1.20:8787", "[::1]:8787"]) {
      expect(httpsAddressFor(new Request(`http://${host}/`)), host).toBeNull();
    }
  });
});

describe("HTTPS visits", () => {
  it("get the page, which tells the browser to use HTTPS from then on", async () => {
    const res = await visit("https://photos.example.org/pricing");
    expect(res.status).toBe(200);
    expect(res.headers.get("strict-transport-security")).toBe("max-age=31536000");
  });
});
