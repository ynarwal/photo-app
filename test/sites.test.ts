import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { servedStylesheet } from "../src/index";
import { GEIST_FONT_PATH } from "../src/fonts";
import { SHARE_ORIGIN } from "../src/core/html";

const MAIN = "https://example.com";
const ACME = "https://photos.acme.test";
const ACME_OTHER_ADDRESS = "https://acme.fallback.test";
const GLOBEX = "https://photos.globex.test";
const PAGE_VISIT = "text/html,application/xhtml+xml,*/*;q=0.8";

const ACME_NAME = "Acme secret party";
const ACME_TOKEN = "a1".repeat(16);
const ACME_PHOTO = "aaaaaaaa-0000-0000-0000-000000000001";
const ACME_DOWNLOAD = "a2".repeat(16);
const ACME_INVITE = "a3".repeat(16);
const ACME_UNSUBSCRIBE = "a4".repeat(16);
const ACME_LOCKED_NAME = "Acme locked party";
const ACME_LOCKED_TOKEN = "a5".repeat(16);
const ACME_INVITE_ONLY_TOKEN = "a6".repeat(16);
const MAIN_NAME = "Main secret party";
const MAIN_TOKEN = "b1".repeat(16);
const MAIN_PHOTO = "bbbbbbbb-0000-0000-0000-000000000001";

let acmeHost = "";

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string, token: string) {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function makeSite(name: string, primary: string, others: string[] = []): Promise<number> {
  const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES (?, ?) RETURNING id").bind(name, Date.now()).first<{ id: number }>();
  const add = env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?, ?, ?)");
  await env.DB.batch([add.bind(new URL(primary).hostname, site!.id, 1), ...others.map((origin) => add.bind(new URL(origin).hostname, site!.id, 0))]);
  return site!.id;
}

async function makeEvent(host: string, name: string, token: string, siteId: number | null, photo: string | null = null): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, site_id) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
    .bind(host, name, "2026-06-01", token, Date.now(), siteId)
    .first<{ id: number }>();
  if (photo) {
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)").bind(photo, row!.id, "Ann", "image/jpeg", Date.now()).run();
    await env.PHOTOS.put(`events/${row!.id}/${photo}/thumb`, "thumb-bytes");
  }
  return row!.id;
}

beforeAll(async () => {
  const acme = await makeSite("Acme", ACME, [ACME_OTHER_ADDRESS]);
  await makeSite("Globex", GLOBEX);
  const acmeId = await makeEvent("acme-host@example.com", ACME_NAME, ACME_TOKEN, acme, ACME_PHOTO);
  await env.DB.prepare("UPDATE events SET download_token = ? WHERE id = ?").bind(ACME_DOWNLOAD, acmeId).run();
  await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, 'sub@example.com', ?, 0, 0)").bind(acmeId, ACME_UNSUBSCRIBE).run();
  const lockedId = await makeEvent("acme-host@example.com", ACME_LOCKED_NAME, ACME_LOCKED_TOKEN, acme);
  await env.DB.prepare("UPDATE events SET password_hash = 'x', password_salt = 'y' WHERE id = ?").bind(lockedId).run();
  const inviteOnlyId = await makeEvent("acme-host@example.com", "Acme invite-only party", ACME_INVITE_ONLY_TOKEN, acme);
  await env.DB.prepare("UPDATE events SET invite_only = 1 WHERE id = ?").bind(inviteOnlyId).run();
  await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, 'guest@example.com', ?, ?)").bind(inviteOnlyId, ACME_INVITE, Date.now()).run();
  await makeEvent("main-host@example.com", MAIN_NAME, MAIN_TOKEN, null, MAIN_PHOTO);
  await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, 'acme-host@example.com', 0)").bind(acme).run();
  acmeHost = await signIn("acme-host@example.com", "tok-acme-host");
});

async function call(origin: string, method: string, path: string, headers: Record<string, string> = {}) {
  const res = await exports.default.fetch(`${origin}${path}`, { method, headers, body: method === "GET" || method === "HEAD" ? null : "{}", redirect: "manual" });
  return { status: res.status, location: res.headers.get("location"), text: await res.text() };
}

function companyEventPaths(): [string, string][] {
  return [
    ["GET", `/e/${ACME_TOKEN}`],
    ["GET", `/e/${ACME_TOKEN}/manifest.webmanifest`],
    ["POST", `/e/${ACME_TOKEN}/name`],
    ["POST", `/e/${ACME_TOKEN}/photos`],
    ["GET", `/e/${ACME_TOKEN}/photos/${ACME_PHOTO}/thumb`],
    ["GET", `/e/${ACME_TOKEN}/photos.zip`],
    ["GET", `/e/${ACME_TOKEN}/slideshow`],
    ["POST", `/e/${ACME_TOKEN}/digest`],
    ["GET", `/e/${ACME_TOKEN}/no-such-route`],
    ["GET", `/e/${ACME_LOCKED_TOKEN}`],
    ["POST", `/e/${ACME_LOCKED_TOKEN}/password`],
    ["GET", `/e/${ACME_INVITE_ONLY_TOKEN}`],
    ["POST", `/e/${ACME_INVITE_ONLY_TOKEN}/invite-link`],
    ["GET", `/i/${ACME_INVITE}`],
    ["GET", `/download/${ACME_DOWNLOAD}.zip`],
    ["GET", `/unsubscribe/${ACME_UNSUBSCRIBE}`],
    ["POST", `/unsubscribe/${ACME_UNSUBSCRIBE}`],
  ];
}

const MAIN_SITE_ONLY_PATHS: [string, string][] = [
  ["GET", "/"],
  ["GET", "/host"],
  ["GET", "/host/new"],
  ["GET", "/host/events/1"],
  ["GET", "/login"],
  ["POST", "/login"],
  ["POST", "/logout"],
  ["GET", "/pricing"],
  ["GET", "/weddings"],
  ["GET", "/demo"],
  ["GET", "/e/demo"],
  ["GET", "/gift"],
  ["GET", "/organisers"],
  ["GET", "/feedback"],
  ["POST", "/feedback"],
  ["POST", "/feedback/answer"],
  ["GET", "/sitemap.xml"],
  ["GET", "/health"],
  ["GET", "/manifest.webmanifest"],
  ["POST", "/stripe/webhook"],
];

describe("a stored hostname", () => {
  it("must be lowercase with no trailing dot, as a request's hostname is read", async () => {
    const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Initech', 0) RETURNING id").first<{ id: number }>();
    const add = env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?, ?, 0)");
    await expect(add.bind("Photos.Initech.test", site!.id).run()).rejects.toThrow(/CHECK constraint failed/);
    await expect(add.bind("photos.initech.test.", site!.id).run()).rejects.toThrow(/CHECK constraint failed/);
    await add.bind("photos.initech.test", site!.id).run();
    expect(await env.DB.prepare("SELECT hostname FROM site_hostnames WHERE site_id = ?").bind(site!.id).all()).toMatchObject({ results: [{ hostname: "photos.initech.test" }] });
  });
});

describe("a company event", () => {
  it("opens on each of its company's addresses", async () => {
    for (const origin of [ACME, ACME_OTHER_ADDRESS]) {
      const page = await call(origin, "GET", `/e/${ACME_TOKEN}`, { accept: PAGE_VISIT });
      expect(page.status, origin).toBe(200);
      expect(page.text).toContain(ACME_NAME);
    }
    const thumb = await call(ACME, "GET", `/e/${ACME_TOKEN}/photos/${ACME_PHOTO}/thumb`);
    expect(thumb.status).toBe(200);
    expect((await call(ACME, "GET", `/e/${ACME_LOCKED_TOKEN}`, { accept: PAGE_VISIT })).text).toContain(ACME_LOCKED_NAME);
    expect((await call(ACME, "GET", `/i/${ACME_INVITE}`)).status).toBe(303);
  });

  it("is not found on another company's address, on any route, and shows nothing of the event", async () => {
    for (const [method, path] of companyEventPaths()) {
      const res = await call(GLOBEX, method, path, { accept: PAGE_VISIT, cookie: acmeHost });
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(res.text).not.toContain("Acme");
    }
    const subscriber = await env.DB.prepare("SELECT 1 FROM digest_subscribers WHERE token = ?").bind(ACME_UNSUBSCRIBE).first();
    expect(subscriber).not.toBeNull();
  });

  it("sends a guest's page visit on the main site to its company's address, with the same path and query", async () => {
    for (const origin of [MAIN, SHARE_ORIGIN]) {
      const res = await call(origin, "GET", `/e/${ACME_TOKEN}?from=qr`, { accept: PAGE_VISIT });
      expect(res.status, origin).toBe(302);
      expect(res.location).toBe(`${ACME}/e/${ACME_TOKEN}?from=qr`);
    }
    expect((await call(MAIN, "GET", `/download/${ACME_DOWNLOAD}.zip`, { accept: PAGE_VISIT })).location).toBe(`${ACME}/download/${ACME_DOWNLOAD}.zip`);
    expect((await call(MAIN, "GET", `/i/${ACME_INVITE}`, { accept: PAGE_VISIT })).location).toBe(`${ACME}/i/${ACME_INVITE}`);
  });

  it("is not found on the main site for a guest's request that isn't a page visit", async () => {
    for (const [method, path] of companyEventPaths()) {
      if (method === "GET") {
        const res = await call(MAIN, method, path, { accept: "image/*" });
        expect(res.status, `${method} ${path}`).toBe(404);
        expect(res.text).not.toContain("Acme");
        continue;
      }
      const res = await call(MAIN, method, path, { accept: PAGE_VISIT });
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(res.text).not.toContain("Acme");
    }
    const subscriber = await env.DB.prepare("SELECT 1 FROM digest_subscribers WHERE token = ?").bind(ACME_UNSUBSCRIBE).first();
    expect(subscriber).not.toBeNull();
  });

  it("still opens on the main site for its host", async () => {
    const page = await call(MAIN, "GET", `/e/${ACME_TOKEN}`, { accept: PAGE_VISIT, cookie: acmeHost });
    expect(page.status).toBe(200);
    expect(page.text).toContain(ACME_NAME);
    const thumb = await call(MAIN, "GET", `/e/${ACME_TOKEN}/photos/${ACME_PHOTO}/thumb`, { cookie: acmeHost });
    expect(thumb.status).toBe(200);
  });
});

describe("a main-site event", () => {
  it("is not found on a company's address", async () => {
    for (const path of [`/e/${MAIN_TOKEN}`, `/e/${MAIN_TOKEN}/photos/${MAIN_PHOTO}/thumb`]) {
      const res = await call(ACME, "GET", path, { accept: PAGE_VISIT });
      expect(res.status, path).toBe(404);
      expect(res.text).not.toContain(MAIN_NAME);
    }
  });

  it("still opens on the main site and on any address that isn't a company's", async () => {
    for (const origin of [MAIN, SHARE_ORIGIN]) {
      const res = await call(origin, "GET", `/e/${MAIN_TOKEN}`, { accept: PAGE_VISIT });
      expect(res.status, origin).toBe(200);
      expect(res.text).toContain(MAIN_NAME);
    }
  });
});

describe("a company's address", () => {
  it("is not found on every route that isn't a guest's, even for a signed-in host", async () => {
    for (const [method, path] of MAIN_SITE_ONLY_PATHS) {
      const res = await call(ACME, method, path, { accept: PAGE_VISIT, cookie: acmeHost });
      expect(res.status, `${method} ${path}`).toBe(404);
    }
  });

  it("serves the files a guest page loads", async () => {
    for (const path of ["/sw.js", "/offline", "/icon.svg", "/icon-180.png", "/privacy", "/terms", "/robots.txt", GEIST_FONT_PATH, servedStylesheet().url]) {
      expect((await call(ACME, "GET", path)).status, path).toBe(200);
    }
  });

  it("does not serve our link preview image", async () => {
    expect((await call(ACME, "GET", "/preview.png")).status).toBe(404);
    expect((await call(MAIN, "GET", "/preview.png")).status).toBe(200);
  });

  it("does not hide the main site's own routes on other addresses", async () => {
    expect((await call(MAIN, "GET", "/login")).status).toBe(200);
    expect((await call(MAIN, "GET", "/host")).status).toBe(302);
  });

  it("is still the company's when the request names it with a trailing dot", async () => {
    const dotted = `${ACME}.`;
    expect((await call(dotted, "GET", "/login", { accept: PAGE_VISIT })).status).toBe(404);
    expect((await call(dotted, "GET", "/host", { accept: PAGE_VISIT, cookie: acmeHost })).status).toBe(404);
    const page = await call(dotted, "GET", `/e/${ACME_TOKEN}`, { accept: PAGE_VISIT });
    expect(page.status).toBe(200);
    expect(page.text).toContain(ACME_NAME);
    expect((await call(dotted, "GET", `/e/${ACME_TOKEN}/photos/${ACME_PHOTO}/thumb`)).status).toBe(200);
    const mainEvent = await call(dotted, "GET", `/e/${MAIN_TOKEN}`, { accept: PAGE_VISIT });
    expect(mainEvent.status).toBe(404);
    expect(mainEvent.text).not.toContain(MAIN_NAME);
  });

  it("is not found for another company's event by HEAD, a percent-encoded path or an uppercase token", async () => {
    const encodedToken = `%61%31${ACME_TOKEN.slice(2)}`;
    const requests: [string, string][] = [
      ["HEAD", `/e/${ACME_TOKEN}`],
      ["HEAD", `/e/${ACME_TOKEN}/photos/${ACME_PHOTO}/thumb`],
      ["GET", `/e/${encodedToken}`],
      ["GET", `/e/${encodedToken}/photos/${ACME_PHOTO}/thumb`],
      ["GET", `/download/${encodedToken}.zip`],
      ["GET", `/e/${ACME_TOKEN.toUpperCase()}`],
      ["GET", `/e/${ACME_TOKEN.toUpperCase()}/photos/${ACME_PHOTO}/thumb`],
      ["GET", `/i/${ACME_INVITE.toUpperCase()}`],
    ];
    for (const [method, path] of requests) {
      const res = await call(GLOBEX, method, path, { accept: PAGE_VISIT, cookie: acmeHost });
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(res.text).not.toContain(ACME_NAME);
    }
  });

  it("lets a guest unsubscribe from its own event", async () => {
    expect((await call(ACME, "GET", `/unsubscribe/${ACME_UNSUBSCRIBE}`)).status).toBe(200);
    const subscriber = await env.DB.prepare("SELECT 1 FROM digest_subscribers WHERE token = ?").bind(ACME_UNSUBSCRIBE).first();
    expect(subscriber).toBeNull();
  });
});
