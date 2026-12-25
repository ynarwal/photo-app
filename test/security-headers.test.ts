import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "f6".repeat(16);
const PHOTO = "ffffffff-0000-0000-0000-000000000006";
const MISSING_PHOTO = "ffffffff-0000-0000-0000-000000000007";
const HOST_EMAIL = "headers-host@example.com";

async function addEvent(): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind(HOST_EMAIL, "Header party", new Date().toISOString().slice(0, 10), TOKEN, Date.now())
    .first<{ id: number }>();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(PHOTO, row!.id, "Ann", "image/jpeg", Date.now())
    .run();
  for (const kind of ["original", "display", "thumb"]) await env.PHOTOS.put(`events/${row!.id}/${PHOTO}/${kind}`, `${kind}-bytes`);
  return row!.id;
}

async function hostCookie(): Promise<string> {
  const token = "tok-headers-host";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(tokenHash, HOST_EMAIL, Date.now() + 3600_000).run();
  return `session=${token}`;
}

function formPost(body: Record<string, string>, cookie = ""): RequestInit {
  return { method: "POST", body: new URLSearchParams(body), headers: { cookie }, redirect: "manual" };
}

function formActionSources(csp: string): string[] {
  const directive = csp.split(";").map((part) => part.trim().split(" ")).find((words) => words[0] === "form-action");
  return directive?.slice(1) ?? [];
}

describe("security headers on every response", () => {
  it("tell the browser not to guess a type, and let pages post forms only to us and Stripe's Checkout", async () => {
    const eventId = await addEvent();
    const host = await hostCookie();
    const guest = { headers: { cookie: "guest_name=Ann" } };
    const requests: [string, string, RequestInit][] = [
      ["home", "/", {}],
      ["pricing", "/pricing", {}],
      ["robots.txt", "/robots.txt", {}],
      ["health", "/health", {}],
      ["the event page", `/e/${TOKEN}`, guest],
      ["a photo", `/e/${TOKEN}/photos/${PHOTO}/display`, guest],
      ["a thumbnail", `/e/${TOKEN}/photos/${PHOTO}/thumb`, guest],
      ["a missing thumbnail", `/e/${TOKEN}/photos/${MISSING_PHOTO}/thumb`, guest],
      ["the zip", `/e/${TOKEN}/photos.zip`, guest],
      ["a zip link", `/e/${TOKEN}/zip-link`, formPost({}, "guest_name=Ann")],
      ["host home", "/host", { headers: { cookie: host } }],
      ["host event page", `/host/events/${eventId}`, { headers: { cookie: host } }],
      ["host signed out", "/host", { redirect: "manual" }],
      ["sign-in page", "/login", {}],
      ["sign-in post", "/login", formPost({ email: "someone@example.com" })],
      ["sign-in code", "/login/code", formPost({ email: "someone@example.com", code: "000000" })],
      ["upgrade page", `/host/events/${eventId}/upgrade`, { headers: { cookie: host } }],
      ["checkout", `/host/events/${eventId}/upgrade`, formPost({}, host)],
      ["not found", "/nowhere", {}],
    ];
    for (const [label, path, init] of requests) {
      const res = await exports.default.fetch(`${ORIGIN}${path}`, init);
      await res.arrayBuffer();
      expect(res.headers.get("x-content-type-options"), `${label} (${res.status})`).toBe("nosniff");
      const isHtml = res.headers.get("content-type")?.startsWith("text/html") ?? false;
      if (!isHtml) continue;
      const csp = res.headers.get("content-security-policy") ?? "";
      expect(formActionSources(csp), label).toEqual(["'self'", "checkout.stripe.com"]);
    }
  });
});
