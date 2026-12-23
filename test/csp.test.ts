import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { contentSecurityPolicy, trusted } from "../src/core/html";

const SERVER_FILES = import.meta.glob<string>(["../src/**/*.{ts,tsx}", "!../src/client/**", "!../src/features/*/client/**"], { query: "?raw", import: "default", eager: true });
const SERVER_SOURCE = Object.values(SERVER_FILES).join("\n");
const INLINE_CODE_IN_SOURCE = /<script(?![^>]*\ssrc)[\s>]|\son[a-z]+=["{]/gi;
const INLINE_SCRIPT = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi;
const INLINE_HANDLER = /\son[a-z]+=(?:"([^"]*)"|'([^']*)')/gi;

const ORIGIN = "https://example.com";
const OPEN_TOKEN = "d4".repeat(16);
const LOCKED_TOKEN = "e5".repeat(16);
const PHOTO = "dddddddd-0000-0000-0000-000000000004";
const HOST_EMAIL = "csp-host@example.com";

async function hashOf(code: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`;
}

function decodeAttribute(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal: string) => String.fromCodePoint(Number(decimal)))
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function directiveSources(csp: string, name: string): string[] {
  const directive = csp.split(";").map((part) => part.trim().split(" ")).find((words) => words[0] === name);
  return directive?.slice(1) ?? [];
}

async function unhashed(snippets: string[], sources: string[]): Promise<string[]> {
  const missing: string[] = [];
  for (const code of snippets) {
    if (!sources.includes(await hashOf(code))) missing.push(code);
  }
  return missing;
}

async function addEvent(token: string, passwordHash: string | null): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, welcome_note, password_hash) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(HOST_EMAIL, "CSP party", today, token, Date.now(), "Welcome, everyone!", passwordHash)
    .first<{ id: number }>();
  return row!.id;
}

async function addPhoto(eventId: number): Promise<void> {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(PHOTO, eventId, "Ann", "image/jpeg", Date.now())
    .run();
  for (const kind of ["original", "display", "thumb"]) await env.PHOTOS.put(`events/${eventId}/${PHOTO}/${kind}`, `${kind}-bytes`);
}

async function hostCookie(): Promise<string> {
  const token = "tok-csp-host";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(tokenHash, HOST_EMAIL, Date.now() + 3600_000).run();
  return `session=${token}`;
}

async function errorPageResponse(): Promise<Response> {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const brokenDb = {
    prepare() {
      throw new Error("database is down");
    },
  };
  const brokenEnv = { ...env, DB: brokenDb } as unknown as Env;
  const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
  const response = await worker.fetch(new Request(`${ORIGIN}/e/${OPEN_TOKEN}`), brokenEnv, ctx);
  log.mockRestore();
  return response;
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

  it("gives a hash to every inline script and handler on every page", async () => {
    const eventId = await addEvent(OPEN_TOKEN, null);
    await addPhoto(eventId);
    await env.DB.prepare("UPDATE events SET faces_enabled = 1 WHERE id = ?").bind(eventId).run();
    await addEvent(LOCKED_TOKEN, "not-a-real-hash");
    const cookies = { visitor: "", guest: "guest_name=Ann", host: await hostCookie() };
    const pages: [keyof typeof cookies, string][] = [
      ["visitor", "/"],
      ["host", "/"],
      ["visitor", "/login"],
      ["visitor", "/login?next=/host/new"],
      ["visitor", "/login/verify?token=expired"],
      ["visitor", "/demo"],
      ["host", "/demo"],
      ["visitor", "/e/demo/slideshow"],
      ["visitor", "/privacy"],
      ["visitor", "/terms"],
      ["visitor", "/offline"],
      ["visitor", "/nowhere"],
      ["visitor", `/e/${OPEN_TOKEN}`],
      ["guest", `/e/${OPEN_TOKEN}`],
      ["host", `/e/${OPEN_TOKEN}`],
      ["guest", `/e/${OPEN_TOKEN}/slideshow`],
      ["guest", `/e/${LOCKED_TOKEN}`],
      ["visitor", `/i/${OPEN_TOKEN}`],
      ["visitor", `/unsubscribe/${OPEN_TOKEN}`],
      ["host", "/host"],
      ["host", "/host/new"],
      ["host", `/host/events/${eventId}`],
      ["host", `/host/events/${eventId}/cards`],
      ["host", `/host/events/${eventId}/upgrade`],
    ];
    const responses: [string, Response][] = [];
    for (const [who, path] of pages) {
      const res = await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie: cookies[who] }, redirect: "manual" });
      responses.push([`${path} as ${who}`, res]);
    }
    responses.push(["the 500 page", await errorPageResponse()]);

    const seen = new Set<string>();
    for (const [label, res] of responses) {
      const page = await res.text();
      expect(res.headers.get("content-type"), label).toMatch(/^text\/html/);
      const csp = res.headers.get("content-security-policy") ?? "";
      const scripts = [...page.matchAll(INLINE_SCRIPT)].map((m) => m[1] ?? "");
      const handlers = [...page.matchAll(INLINE_HANDLER)].map((m) => decodeAttribute(m[1] ?? m[2] ?? ""));
      const missing = [
        ...(await unhashed(scripts, directiveSources(csp, "script-src"))),
        ...(await unhashed(handlers, directiveSources(csp, "script-src-attr"))),
      ];
      expect(missing, `inline code on ${label} without a hash; wrap it in trusted()`).toEqual([]);
      for (const code of [...scripts, ...handlers]) seen.add(code);
    }
    const sitesInSource = SERVER_SOURCE.match(INLINE_CODE_IN_SOURCE)?.length ?? 0;
    expect(seen.size, "inline code in src that none of these pages shows; add its page to this list").toBeGreaterThanOrEqual(sitesInSource);
  });
});
