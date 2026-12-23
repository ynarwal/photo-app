import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { Hono } from "hono";
import { inspectRoutes } from "hono/dev";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { app } from "../src/index";

const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx,js}", { query: "?raw", import: "default", eager: true });
const source = Object.values(SOURCE_FILES).join("\n");

const ORIGIN = "https://example.com";
const UNKNOWN_TOKEN = "0".repeat(32);
const A_TOKEN = "a1".repeat(16);
const B_TOKEN = "b2".repeat(16);
const A_PHOTO = "aaaaaaaa-0000-0000-0000-000000000001";
const B_PHOTO = "bbbbbbbb-0000-0000-0000-000000000002";
const C_TOKEN = "c3".repeat(16);
const C_PHOTO = "cccccccc-0000-0000-0000-000000000003";
const SECRET_NAME = "Secret party of host A";
const A_MESSAGE = "aaaaaaaa-1111-0000-0000-000000000001";
const A_LOGO = "a0".repeat(16);
const PACK_LOGO = "b7".repeat(16);

const COVERED_ROUTES = [
  "GET /health",
  "GET /login",
  "GET /demo",
  "GET /privacy",
  "GET /terms",
  "GET /robots.txt",
  "GET /sitemap.xml",
  "POST /login",
  "GET /login/verify",
  "POST /login/verify",
  "POST /login/code",
  "GET /host",
  "GET /host/new",
  "POST /host",
  "POST /host/agent",
  "POST /logout",
  "GET /host/packs",
  "POST /host/packs",
  "POST /host/packs/logo",
  "POST /host/packs/logo/remove",
  "GET /host/packs/logo/:logo{[0-9a-f]{32}}",
  "POST /host/packs/colour",
  "POST /host/packs/refund",
  "POST /stripe/webhook",
  "GET /gift",
  "POST /gift",
  "GET /feedback",
  "POST /feedback",
  "POST /feedback/answer",
  "GET /manifest.webmanifest",
  "GET /sw.js",
  "GET /offline",
  "GET /fonts/wrapper-800.woff2",
  "GET /fonts/geist-variable.woff2",
  "GET /fonts/geist-mono-500.woff2",
  "GET /fonts/alumni-sans-variable.woff2",
  "GET /fonts/albert-sans-variable.woff2",
  "GET /fonts/jetbrains-mono-500.woff2",
  "GET /icon.svg",
  "GET /icon-180.png",
  "GET /icon-512.png",
  "GET /preview.png",
  "GET /assets/:file{[a-z-]+\\.[0-9a-f]+\\.js}",
  "GET /assets/:file{styles\\.[0-9a-f]+\\.css}",
  "ALL /",
  "GET /weddings",
  "GET /birthdays",
  "GET /races",
  "GET /conferences",
  "GET /trips",
  "GET /work-events",
  "GET /street-parties",
  "GET /pricing",
  "GET /host/events/:id{[0-9]+}",
  "GET /host/events/:id{[0-9]+}/:page{guest-page|settings|stats}",
  "POST /host/events/:id{[0-9]+}/agent",
  "POST /host/events/:id{[0-9]+}/challenges",
  "POST /host/events/:id{[0-9]+}/challenges/:challengeId{[0-9]+}/up",
  "POST /host/events/:id{[0-9]+}/challenges/:challengeId{[0-9]+}/down",
  "POST /host/events/:id{[0-9]+}/challenges/:challengeId{[0-9]+}/remove",
  "GET /host/events/:id{[0-9]+}/cards",
  "POST /host/events/:id{[0-9]+}/kit-line",
  "GET /host/events/:id{[0-9]+}/qr.svg",
  "POST /host/events/:id{[0-9]+}/revoke",
  "POST /host/events/:id{[0-9]+}/faces",
  "POST /host/events/:id{[0-9]+}/approval",
  "POST /host/events/:id{[0-9]+}/flag-photos",
  "POST /host/events/:id{[0-9]+}/notifications",
  "POST /host/events/:id{[0-9]+}/notifications/status",
  "POST /host/events/:id{[0-9]+}/notifications/off",
  "POST /host/events/:id{[0-9]+}/photo-map",
  "POST /host/events/:id{[0-9]+}/just-me",
  "POST /host/events/:id{[0-9]+}/likes",
  "POST /host/events/:id{[0-9]+}/comments",
  "POST /host/events/:id{[0-9]+}/review/:target{all|[0-9a-f-]{36}}/:action{approve|delete}",
  "POST /host/events/:id{[0-9]+}/extend",
  "POST /host/events/:id{[0-9]+}/delete",
  "POST /host/events/:id{[0-9]+}/details",
  "POST /host/events/:id{[0-9]+}/welcome",
  "POST /host/events/:id{[0-9]+}/checklist",
  "GET /host/events/:id{[0-9]+}/cover-photos",
  "GET /host/events/:id{[0-9]+}/edit",
  "POST /host/events/:id{[0-9]+}/password",
  "GET /e/:token{[0-9a-f]{32}}",
  "POST /e/:token{[0-9a-f]{32}}/name",
  "POST /e/:token{[0-9a-f]{32}}/photos",
  "GET /e/:token{[0-9a-f]{32}}/photos/:id{[0-9a-f-]{36}}/:kind{thumb|display|original}",
  "POST /e/:token{[0-9a-f]{32}}/photos/known",
  "POST /e/:token{[0-9a-f]{32}}/clips",
  "PUT /e/:token{[0-9a-f]{32}}/clips/:id{[0-9a-f-]{36}}/:file{original|clip}/:part{[0-9]+}",
  "POST /e/:token{[0-9a-f]{32}}/clips/:id{[0-9a-f-]{36}}",
  "GET /e/:token{[0-9a-f]{32}}/photos/:id{[0-9a-f-]{36}}/clip",
  "POST /e/:token{[0-9a-f]{32}}/photos/direct",
  "POST /e/:token{[0-9a-f]{32}}/photos/direct/:id{[0-9a-f-]{36}}",
  "GET /e/:token{[0-9a-f]{32}}/photos.zip",
  "POST /e/:token{[0-9a-f]{32}}/photos.zip",
  "POST /e/:token{[0-9a-f]{32}}/zip-link",
  "GET /download/:file{[0-9a-f]{32}\\.zip}",
  "POST /host/events/:id{[0-9]+}/download-link",
  "POST /host/events/:id{[0-9]+}/reports/:photoId{[0-9a-f-]{36}}/:action{keep|delete}",
  "GET /e/:token{[0-9a-f]{32}}/manifest.webmanifest",
  "ALL /e/:token/password",
  "GET /e/:token{[0-9a-f]{32}}/faces",
  "POST /e/:token{[0-9a-f]{32}}/faces",
  "POST /e/:token{[0-9a-f]{32}}/notifications",
  "POST /e/:token{[0-9a-f]{32}}/notifications/status",
  "POST /e/:token{[0-9a-f]{32}}/notifications/off",
  "POST /e/:token{[0-9a-f]{32}}/upload-failed",
  "POST /e/:token{[0-9a-f]{32}}/digest",
  "GET /unsubscribe/:token{[0-9a-f]{32}}",
  "POST /unsubscribe/:token{[0-9a-f]{32}}",
  "ALL /e/*",
  "POST /host/events/:id{[0-9]+}/invite-only",
  "POST /host/events/:id{[0-9]+}/invites",
  "GET /i/:token{[0-9a-f]{32}}",
  "POST /e/:token{[0-9a-f]{32}}/invite-link",
  "POST /host/events/:id{[0-9]+}/invites/remove",
  "GET /e/:token{[0-9a-f]{32}}/slideshow",
  "GET /e/:token{[0-9a-f]{32}}/slideshow/photos",
  "GET /e/:token{[0-9a-f]{32}}/albums",
  "GET /e/:token{[0-9a-f]{32}}/album",
  "GET /e/:token{[0-9a-f]{32}}/guestbook",
  "POST /e/:token{[0-9a-f]{32}}/guestbook",
  "POST /e/:token{[0-9a-f]{32}}/guestbook/voice",
  "GET /e/:token{[0-9a-f]{32}}/guestbook.zip",
  "GET /e/:token{[0-9a-f]{32}}/guestbook/:id{[0-9a-f-]{36}}/audio",
  "POST /e/:token{[0-9a-f]{32}}/guestbook/:id{[0-9a-f-]{36}}/delete",
  "POST /e/:token{[0-9a-f]{32}}/photos/delete",
  "POST /e/:token{[0-9a-f]{32}}/photos/delete-by",
  "POST /e/:token{[0-9a-f]{32}}/photos/:id{[0-9a-f-]{36}}/delete",
  "POST /e/:token{[0-9a-f]{32}}/albums",
  "POST /e/:token{[0-9a-f]{32}}/albums/:id{[0-9]+}/rename",
  "POST /e/:token{[0-9a-f]{32}}/albums/:id{[0-9]+}/delete",
  "GET /e/:token{[0-9a-f]{32}}/photos/:id{[0-9a-f-]{36}}/comments",
  "POST /e/:token{[0-9a-f]{32}}/photos/:id{[0-9a-f-]{36}}/comments",
  "POST /e/:token{[0-9a-f]{32}}/photos/:id{[0-9a-f-]{36}}/comments/:commentId{[0-9]+}/delete",
  "POST /e/:token{[0-9a-f]{32}}/photos/:id{[0-9a-f-]{36}}/star",
  "DELETE /e/:token{[0-9a-f]{32}}/photos/:id{[0-9a-f-]{36}}/star",
  "POST /e/:token{[0-9a-f]{32}}/photos/:id{[0-9a-f-]{36}}/cover",
  "POST /e/:token{[0-9a-f]{32}}/photos/:id{[0-9a-f-]{36}}/album",
  "POST /e/:token{[0-9a-f]{32}}/photos/:id{[0-9a-f-]{36}}/report",
  "GET /e/:token{[0-9a-f]{32}}/photos/:id{[0-9a-f-]{36}}/like",
  "POST /e/:token{[0-9a-f]{32}}/photos/:id{[0-9a-f-]{36}}/like",
  "DELETE /e/:token{[0-9a-f]{32}}/photos/:id{[0-9a-f-]{36}}/like",
  "ALL /e/demo/*",
  "POST /host/events/:id{[0-9]+}/reveal",
  "POST /host/events/:id{[0-9]+}/wrapper",
  "POST /host/events/:id{[0-9]+}/logo",
  "POST /host/events/:id{[0-9]+}/logo/remove",
  "GET /e/:token{[0-9a-f]{32}}/logo/:logo{[0-9a-f]{32}}",
  "GET /e/:token{[0-9a-f]{32}}/theme/:file{[a-z0-9_.-]+}",
  // A company's app icon, which every page of its paid events links to. It holds no event's data.
  "GET /site-icons/:site{[0-9]+}/:file{[a-z0-9_.-]+}",
  // A company's link preview image, which chat apps fetch without the event's password or invite. It holds no event's data.
  "GET /site-previews/:site{[0-9]+}/:file{[a-z0-9_.-]+}",
  // A company's fonts, which the inline theme on its password and invite screens loads too. They hold no event's data.
  "GET /site-fonts/:site{[0-9]+}/:file{[a-z0-9_.-]+}",
  // A company's header image, which its themed pages show behind the event's header. It holds no event's data.
  "GET /site-headers/:site{[0-9]+}/:file{[a-z0-9_.-]+}",
  // The live logo alone on a company's address, which emails load without the event's cookies.
  "GET /theme/:file{[a-z0-9_.-]+}",
  "GET /host/events/:id{[0-9]+}/upgrade",
  "POST /host/events/:id{[0-9]+}/upgrade",
  "POST /host/events/:id{[0-9]+}/use-prepaid",
];

let aId = 0;
let cId = 0;
let aComment = 0;
let aAlbum = 0;
let aChallenge = 0;
let hostA = "";
let hostB = "";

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

async function makeEvent(host: string, name: string, token: string, photo: string) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(host, name, "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(photo, row!.id, "Ann", "image/jpeg", Date.now())
    .run();
  await env.PHOTOS.put(`events/${row!.id}/${photo}/original`, "original-bytes");
  await env.PHOTOS.put(`events/${row!.id}/${photo}/thumb`, "thumb-bytes");
  await env.PHOTOS.put(`events/${row!.id}/${photo}/display`, "display-bytes");
  return row!.id;
}

beforeAll(async () => {
  aId = await makeEvent("access-a@example.com", SECRET_NAME, A_TOKEN, A_PHOTO);
  await makeEvent("access-b@example.com", "Party B", B_TOKEN, B_PHOTO);
  const comment = await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (?, ?, ?, ?) RETURNING id")
    .bind(A_PHOTO, "Ann", "hello", Date.now())
    .first<{ id: number }>();
  aComment = comment!.id;
  const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, ?, ?) RETURNING id")
    .bind(aId, "Ceremony", Date.now())
    .first<{ id: number }>();
  aAlbum = album!.id;
  await env.DB.prepare("INSERT INTO guestbook (id, event_id, guest_name, audio_type, duration_s, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(A_MESSAGE, aId, "Ann", "audio/webm", 5, Date.now())
    .run();
  await env.PHOTOS.put(`events/${aId}/guestbook/${A_MESSAGE}`, "voice-bytes");
  await env.DB.prepare("UPDATE events SET logo = ? WHERE id = ?").bind(A_LOGO, aId).run();
  await env.PHOTOS.put(`events/${aId}/logo/${A_LOGO}`, "logo-bytes", { httpMetadata: { contentType: "image/png" } });
  const challenge = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (?, ?, ?, 1) RETURNING id")
    .bind(aId, "The cake", Date.now())
    .first<{ id: number }>();
  aChallenge = challenge!.id;
  hostA = await signIn("access-a@example.com", "tok-access-a");
  hostB = await signIn("access-b@example.com", "tok-access-b");
  cId = await makeEvent("access-c@example.com", "Locked party C", C_TOKEN, C_PHOTO);
  const hostC = await signIn("access-c@example.com", "tok-access-c");
  expect((await call("POST", `/host/events/${cId}/password`, hostC)).status).toBe(303);
});

async function call(method: string, path: string, cookie = "") {
  const isForm = path.startsWith("/host");
  const res = await exports.default.fetch(`${ORIGIN}${path}`, {
    method,
    headers: { cookie, "content-type": isForm ? "application/x-www-form-urlencoded" : "application/json" },
    body: method === "GET" ? null : isForm ? "faces=1&protect=1&password=open-sesame&name=x&date=2026-06-01" : JSON.stringify({ name: "x", body: "x" }),
    redirect: "manual",
  });
  return { status: res.status, location: res.headers.get("location"), text: await res.text() };
}

async function eventAUnchanged() {
  const event = await env.DB.prepare("SELECT name, event_date, share_token, extended, faces_enabled, password_hash, starred_at, reveal_mode, reveal_at FROM events JOIN photos ON photos.event_id = events.id WHERE events.id = ?")
    .bind(aId)
    .first();
  expect(event).toEqual({ name: SECRET_NAME, event_date: "2026-06-01", share_token: A_TOKEN, extended: 0, faces_enabled: 0, password_hash: null, starred_at: null, reveal_mode: "now", reveal_at: null });
  const counts = await env.DB.prepare(
    "SELECT (SELECT COUNT(*) FROM photos WHERE event_id = ?1) AS photos, (SELECT COUNT(*) FROM comments WHERE photo_id = ?2) AS comments, (SELECT COUNT(*) FROM likes WHERE photo_id = ?2) AS likes, (SELECT name FROM albums WHERE id = ?3) AS album",
  )
    .bind(aId, A_PHOTO, aAlbum)
    .first();
  expect(counts).toEqual({ photos: 1, comments: 1, likes: 0, album: "Ceremony" });
  expect(await env.PHOTOS.head(`events/${aId}/${A_PHOTO}/original`)).not.toBeNull();
  const messages = await env.DB.prepare("SELECT id FROM guestbook WHERE event_id = ?").bind(aId).all();
  expect(messages.results).toEqual([{ id: A_MESSAGE }]);
  expect(await env.PHOTOS.head(`events/${aId}/guestbook/${A_MESSAGE}`)).not.toBeNull();
  const albums = await env.DB.prepare("SELECT name, challenge_position AS position FROM albums WHERE event_id = ? ORDER BY id").bind(aId).all();
  expect(albums.results).toEqual([{ name: "Ceremony", position: null }, { name: "The cake", position: 1 }]);
  expect(await env.DB.prepare("SELECT logo FROM events WHERE id = ?").bind(aId).first()).toEqual({ logo: A_LOGO });
  expect(await env.PHOTOS.head(`events/${aId}/logo/${A_LOGO}`)).not.toBeNull();
}

type RegisteredRoute = { method: string; path: string; isMiddleware: boolean };

// The legacy dispatcher behind it is covered by the `route ===` and `_PATH_PATTERN` scans.
const LEGACY_CATCH_ALL = "ALL /*";

function discoverRoutes(source: string, registered: readonly RegisteredRoute[]): string[] {
  const exactRoutes = [
    ...[...source.matchAll(/route === ["`]([A-Z]+ [^"`]*)["`]/g)].map((m) => m[1]!),
    ...[...source.matchAll(/^app\.(get|post)\("([^"]+)"/gm)].map((m) => `${m[1]!.toUpperCase()} ${m[2]!}`),
  ];
  const patterns = [...source.matchAll(/const ([A-Z_]+_PATH_PATTERN) =/g)].map((m) => m[1]!);
  const appRoutes = registered.filter((route) => !route.isMiddleware).map((route) => `${route.method} ${route.path}`);
  const unscannedAppRoutes = [...new Set(appRoutes)].filter((route) => route !== LEGACY_CATCH_ALL && !exactRoutes.includes(route));
  return [...exactRoutes, ...patterns, ...unscannedAppRoutes].sort();
}

describe("route inventory", () => {
  it("covers every route the Worker serves", () => {
    expect(discoverRoutes(source, inspectRoutes(app))).toEqual([...COVERED_ROUTES].sort());
  });

  it("reports a route on a sub-app mounted with app.route that has no row", () => {
    const feature = new Hono();
    feature.onError(() => new Response("feature error", { status: 500 }));
    feature.use(async (_c, next) => next());
    feature.get("/photos", () => new Response("photos"));
    const parent = new Hono();
    parent.get("/health", () => new Response("ok"));
    parent.route("/feature", feature);
    parent.all("*", () => new Response("legacy"));
    const table = ["GET /health"];

    const discovered = discoverRoutes('app.get("/health", () => ok);', inspectRoutes(parent));

    expect(discovered).toEqual(["GET /feature/photos", "GET /health"]);
    expect(discovered.filter((route) => !table.includes(route))).toEqual(["GET /feature/photos"]);
  });
});

function eventPaths(token: string, photo: string): [string, string][] {
  return [
    ["GET", `/e/${token}`],
    ["POST", `/e/${token}/name`],
    ["POST", `/e/${token}/photos`],
    ["POST", `/e/${token}/photos/known`],
    ["POST", `/e/${token}/clips`],
    ["PUT", `/e/${token}/clips/${photo}/original/1`],
    ["POST", `/e/${token}/clips/${photo}`],
    ["GET", `/e/${token}/photos/${photo}/clip`],
    ["POST", `/e/${token}/photos/direct`],
    ["POST", `/e/${token}/photos/direct/${photo}`],
    ["POST", `/e/${token}/digest`],
    ["GET", `/e/${token}/faces`],
    ["POST", `/e/${token}/faces`],
    ["POST", `/e/${token}/upload-failed`],
    ["GET", `/e/${token}/photos.zip`],
    ["POST", `/e/${token}/photos.zip`],
    ["POST", `/e/${token}/zip-link`],
    ["GET", `/e/${token}/slideshow`],
    ["GET", `/e/${token}/slideshow/photos`],
    ["GET", `/e/${token}/photos/${photo}/thumb`],
    ["GET", `/e/${token}/photos/${photo}/display`],
    ["GET", `/e/${token}/photos/${photo}/original`],
    ["GET", `/e/${token}/photos/${photo}/comments`],
    ["POST", `/e/${token}/photos/${photo}/comments`],
    ["POST", `/e/${token}/photos/${photo}/comments/${aComment}/delete`],
    ["GET", `/e/${token}/photos/${photo}/like`],
    ["POST", `/e/${token}/photos/${photo}/like`],
    ["POST", `/e/${token}/photos/${photo}/star`],
    ["POST", `/e/${token}/photos/${photo}/cover`],
    ["POST", `/e/${token}/photos/${photo}/album`],
    ["POST", `/e/${token}/photos/${photo}/report`],
    ["POST", `/e/${token}/photos/${photo}/delete`],
    ["POST", `/e/${token}/photos/delete`],
    ["POST", `/e/${token}/photos/delete-by`],
    ["POST", `/e/${token}/albums`],
    ["POST", `/e/${token}/albums/${aAlbum}/rename`],
    ["POST", `/e/${token}/albums/${aAlbum}/delete`],
    ["GET", `/e/${token}/albums`],
    ["GET", `/e/${token}/album`],
    ["GET", `/e/${token}/guestbook`],
    ["POST", `/e/${token}/guestbook`],
    ["GET", `/e/${token}/guestbook.zip`],
    ["POST", `/e/${token}/notifications`],
    ["POST", `/e/${token}/notifications/status`],
    ["POST", `/e/${token}/notifications/off`],
    ["POST", `/e/${token}/guestbook/voice?duration=5`],
    ["GET", `/e/${token}/guestbook/${A_MESSAGE}/audio`],
    ["GET", `/e/${token}/logo/${A_LOGO}`],
    ["GET", `/e/${token}/theme/logo.png`],
    ["POST", `/e/${token}/guestbook/${A_MESSAGE}/delete`],
  ];
}

describe("security headers", () => {
  it("are on every HTML response from the route table", async () => {
    const getOnly = (paths: [string, string][]) => paths.filter(([method]) => method === "GET");
    const targets: [string, string][] = [
      ...getOnly(eventPaths(A_TOKEN, A_PHOTO)),
      ...getOnly(eventPaths(UNKNOWN_TOKEN, A_PHOTO)),
      ["GET", "/login"],
      ["GET", "/demo"],
      ["GET", "/privacy"],
      ["GET", "/terms"],
      ["GET", "/birthdays"],
      ["GET", "/pricing"],
      ["GET", "/feedback"],
      ["GET", "/e/demo/slideshow"],
      ["GET", "/host"],
      ["GET", "/host/new"],
      ["GET", `/host/events/${aId}`],
      ["GET", `/host/events/${aId}/guest-page`],
      ["GET", `/host/events/${aId}/settings`],
      ["GET", `/host/events/${aId}/stats`],
      ["GET", `/host/events/${aId}/edit`],
      ["GET", `/host/events/${aId}/cards`],
      ["GET", `/host/events/${aId}/qr.svg`],
      ["GET", `/host/events/${aId}/face-test`],
      ["GET", "/nowhere"],
    ];
    let htmlCount = 0;
    for (const [method, path] of targets) {
      const res = await exports.default.fetch(`${ORIGIN}${path}`, {
        method,
        headers: { cookie: `${hostA}; guest_name=Ann` },
        redirect: "manual",
      });
      await res.text();
      if (!res.headers.get("content-type")?.startsWith("text/html")) continue;
      htmlCount++;
      const label = `${method} ${path}`;
      expect(res.headers.get("x-content-type-options"), label).toBe("nosniff");
      expect(res.headers.get("x-frame-options"), label).toBe("DENY");
      const csp = res.headers.get("content-security-policy") ?? "";
      expect(csp, label).toContain("default-src 'self'");
      expect(csp, label).toContain("frame-ancestors 'none'");
      expect(res.headers.get("referrer-policy"), label).toBe("no-referrer");
      expect(res.headers.get("permissions-policy"), label).toBe("camera=(self), microphone=(self)");
    }
    expect(htmlCount).toBeGreaterThan(5);
  });
});

describe("a stranger without the event link", () => {
  const paths = () => [
    ...eventPaths(UNKNOWN_TOKEN, A_PHOTO),
    ["GET", `/e/${UNKNOWN_TOKEN}/manifest.webmanifest`],
    ["POST", `/e/${UNKNOWN_TOKEN}/password`],
    ["GET", `/download/${UNKNOWN_TOKEN}.zip`],
  ];

  it("gets 404 from every event route, even when signed in as the host", async () => {
    for (const cookie of ["", hostA]) {
      for (const [method, path] of paths()) {
        const res = await call(method!, path!, cookie);
        expect(res.status, `${method} ${path}`).toBe(404);
        expect(res.text).not.toContain(SECRET_NAME);
      }
    }
    await eventAUnchanged();
  });
});

describe("a guest of event B", () => {
  const paths = () => [
    ["GET", `/e/${B_TOKEN}/photos/${A_PHOTO}/thumb`],
    ["GET", `/e/${B_TOKEN}/photos/${A_PHOTO}/display`],
    ["GET", `/e/${B_TOKEN}/photos/${A_PHOTO}/original`],
    ["GET", `/e/${B_TOKEN}/photos/${A_PHOTO}/comments`],
    ["POST", `/e/${B_TOKEN}/photos/${A_PHOTO}/comments`],
    ["GET", `/e/${B_TOKEN}/photos/${A_PHOTO}/like`],
    ["POST", `/e/${B_TOKEN}/photos/${A_PHOTO}/like`],
    ["POST", `/e/${B_TOKEN}/photos/${A_PHOTO}/report`],
    ["GET", `/e/${B_TOKEN}/guestbook/${A_MESSAGE}/audio`],
    ["GET", `/e/${B_TOKEN}/logo/${A_LOGO}`],
    ["POST", `/e/${B_TOKEN}/guestbook/${A_MESSAGE}/delete`],
  ];

  it("cannot reach event A's photos through event B's link", async () => {
    for (const [method, path] of paths()) {
      const res = await call(method!, path!, "guest_name=Bob");
      expect(res.status, `${method} ${path}`).toBe(404);
    }
    await eventAUnchanged();
  });

  it("does not see event A in event B's page or zip", async () => {
    const page = await call("GET", `/e/${B_TOKEN}`, "guest_name=Bob");
    expect(page.status).toBe(200);
    expect(page.text).not.toContain(SECRET_NAME);
    expect(page.text).not.toContain(A_PHOTO);
    for (const path of [`/e/${B_TOKEN}/photos.zip`, `/e/${B_TOKEN}/slideshow`, `/e/${B_TOKEN}/slideshow/photos`, `/e/${B_TOKEN}/guestbook`]) {
      const res = await call("GET", path, "guest_name=Bob");
      expect(res.status, path).toBe(200);
      expect(res.text, path).not.toContain(A_PHOTO);
      expect(res.text, path).not.toContain(A_MESSAGE);
    }
  });

  it("cannot do host-only actions on event A even with its link", async () => {
    const hostOnly = [
      ["POST", `/e/${A_TOKEN}/photos/${A_PHOTO}/delete`],
      ["POST", `/e/${A_TOKEN}/photos/${A_PHOTO}/star`],
      ["POST", `/e/${A_TOKEN}/photos/${A_PHOTO}/cover`],
      ["POST", `/e/${A_TOKEN}/photos/${A_PHOTO}/album`],
      ["POST", `/e/${A_TOKEN}/photos/${A_PHOTO}/comments/${aComment}/delete`],
      ["POST", `/e/${A_TOKEN}/albums`],
      ["POST", `/e/${A_TOKEN}/albums/${aAlbum}/rename`],
      ["POST", `/e/${A_TOKEN}/albums/${aAlbum}/delete`],
      ["POST", `/e/${A_TOKEN}/guestbook/${A_MESSAGE}/delete`],
      ["GET", `/e/${A_TOKEN}/guestbook.zip`],
    ];
    for (const [method, path] of hostOnly) {
      expect((await call(method!, path!, "guest_name=Bob")).status, `${method} ${path}`).toBe(403);
    }
    await eventAUnchanged();
  });
});

function hostEventRoutes(id: number): [string, string][] {
  return [
    ["GET", `/host/events/${id}`],
    ["GET", `/host/events/${id}/guest-page`],
    ["GET", `/host/events/${id}/settings`],
    ["GET", `/host/events/${id}/stats`],
    ["GET", `/host/events/${id}/cards`],
    ["GET", `/host/events/${id}/qr.svg`],
    ["GET", `/host/events/${id}/face-test`],
    ["GET", `/host/events/${id}/cover-photos`],
    ["GET", `/host/events/${id}/edit`],
    ["POST", `/host/events/${id}/revoke`],
    ["POST", `/host/events/${id}/faces`],
    ["POST", `/host/events/${id}/approval`],
    ["POST", `/host/events/${id}/flag-photos`],
    ["POST", `/host/events/${id}/notifications`],
    ["POST", `/host/events/${id}/notifications/status`],
    ["POST", `/host/events/${id}/notifications/off`],
    ["POST", `/host/events/${id}/photo-map`],
    ["POST", `/host/events/${id}/just-me`],
    ["POST", `/host/events/${id}/likes`],
    ["POST", `/host/events/${id}/comments`],
    ["POST", `/host/events/${id}/review/${A_PHOTO}/approve`],
    ["POST", `/host/events/${id}/review/${A_PHOTO}/delete`],
    ["POST", `/host/events/${id}/review/all/approve`],
    ["POST", `/host/events/${id}/reports/${A_PHOTO}/keep`],
    ["POST", `/host/events/${id}/reports/${A_PHOTO}/delete`],
    ["POST", `/host/events/${id}/extend`],
    ["POST", `/host/events/${id}/delete`],
    ["POST", `/host/events/${id}/password`],
    ["POST", `/host/events/${id}/invite-only`],
    ["POST", `/host/events/${id}/invites`],
    ["POST", `/host/events/${id}/invites/remove`],
    ["POST", `/host/events/${id}/download-link`],
    ["POST", `/host/events/${id}/challenges`],
    ["POST", `/host/events/${id}/challenges/${aChallenge}/up`],
    ["POST", `/host/events/${id}/challenges/${aChallenge}/down`],
    ["POST", `/host/events/${id}/challenges/${aChallenge}/remove`],
    ["POST", `/host/events/${id}/reveal`],
    ["POST", `/host/events/${id}/wrapper`],
    ["POST", `/host/events/${id}/logo`],
    ["POST", `/host/events/${id}/logo/remove`],
    ["POST", `/host/events/${id}/details`],
    ["POST", `/host/events/${id}/checklist`],
    ["POST", `/host/events/${id}/kit-line`],
    ["POST", `/host/events/${id}/upgrade`],
    ["POST", `/host/events/${id}/use-prepaid`],
    ["GET", `/host/events/${id}/upgrade`],
    ["POST", `/host/events/${id}/agent`],
  ];
}

describe("host B", () => {
  it("cannot open or change host A's event", async () => {
    const hostRoutes = hostEventRoutes(aId);
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    for (const [method, path] of hostRoutes) {
      const res = await call(method!, path!, hostB);
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(res.text).not.toContain(SECRET_NAME);
    }
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    const list = await call("GET", "/host", hostB);
    expect(list.text).not.toContain(SECRET_NAME);
    expect(list.text).not.toContain(A_TOKEN);
    await eventAUnchanged();
  });

  it("cannot use event B's host powers on event A's photos", async () => {
    expect((await call("POST", `/e/${B_TOKEN}/photos/${A_PHOTO}/delete`, hostB)).status).toBe(404);
    expect((await call("POST", `/e/${B_TOKEN}/photos/${A_PHOTO}/star`, hostB)).status).toBe(404);
    expect((await call("POST", `/e/${B_TOKEN}/photos/${A_PHOTO}/cover`, hostB)).status).toBe(404);
    expect((await call("POST", `/e/${B_TOKEN}/photos/${A_PHOTO}/album`, hostB)).status).toBe(404);
    expect((await call("POST", `/e/${B_TOKEN}/photos/${A_PHOTO}/comments/${aComment}/delete`, hostB)).status).toBe(404);
    expect((await call("POST", `/e/${B_TOKEN}/albums/${aAlbum}/rename`, hostB)).status).toBe(404);
    expect((await call("POST", `/e/${B_TOKEN}/albums/${aAlbum}/delete`, hostB)).status).toBe(404);
    expect((await call("POST", `/e/${B_TOKEN}/guestbook/${A_MESSAGE}/delete`, hostB)).status).toBe(404);
    expect((await call("POST", `/e/${A_TOKEN}/guestbook/${A_MESSAGE}/delete`, hostB)).status).toBe(403);
    expect((await call("GET", `/e/${A_TOKEN}/guestbook.zip`, hostB)).status).toBe(403);
    await eventAUnchanged();
  });

});

const COMPANY_SECRET = "Secret party of the company";

describe("a member of a company", () => {
  let companyEvent = 0;
  let member = "";
  let otherCompanyMember = "";

  beforeAll(async () => {
    const addSite = env.DB.prepare("INSERT INTO sites (name, created_at) VALUES (?, ?) RETURNING id");
    const company = await addSite.bind("Access Co", Date.now()).first<{ id: number }>();
    const other = await addSite.bind("Other Co", Date.now()).first<{ id: number }>();
    const addMember = env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, ?)");
    await env.DB.batch([
      env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?, ?, 1)").bind("photos.access-co.test", company!.id),
      addMember.bind(company!.id, "access-a@example.com", Date.now()),
      addMember.bind(company!.id, "access-member@example.com", Date.now()),
      addMember.bind(other!.id, "access-other-co@example.com", Date.now()),
    ]);
    const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, site_id) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
      .bind("access-a@example.com", COMPANY_SECRET, "2026-06-01", "c0".repeat(16), Date.now(), company!.id)
      .first<{ id: number }>();
    companyEvent = row!.id;
    member = await signIn("access-member@example.com", "tok-access-member");
    otherCompanyMember = await signIn("access-other-co@example.com", "tok-access-other-co");
  });

  async function expectRefused(eventId: number, cookie: string, secret: string) {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    for (const [method, path] of hostEventRoutes(eventId)) {
      const res = await call(method, path, cookie);
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(res.text).not.toContain(secret);
    }
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  }

  it("cannot open or change the personal event of another member of the same company", async () => {
    await expectRefused(aId, member, SECRET_NAME);
    expect((await call("POST", `/e/${A_TOKEN}/guestbook/${A_MESSAGE}/delete`, member)).status).toBe(403);
    expect((await call("GET", `/e/${A_TOKEN}/guestbook.zip`, member)).status).toBe(403);
    const list = await call("GET", "/host", member);
    expect(list.text).not.toContain(SECRET_NAME);
    expect(list.text).toContain(COMPANY_SECRET);
    await eventAUnchanged();
  });

  it("of another company, or of none, cannot open or change the company's events", async () => {
    await expectRefused(companyEvent, otherCompanyMember, COMPANY_SECRET);
    await expectRefused(companyEvent, hostB, COMPANY_SECRET);
    for (const cookie of [otherCompanyMember, hostB]) expect((await call("GET", "/host", cookie)).text).not.toContain(COMPANY_SECRET);
  });

  it("can open the company's event, so the refusals above are real", async () => {
    const res = await call("GET", `/host/events/${companyEvent}`, member);
    expect(res.status).toBe(200);
    expect(res.text).toContain(COMPANY_SECRET);
  });
});

describe("anyone opening the sample event", () => {
  it("sees only made-up photos and can never reach a real event through it", async () => {
    for (const cookie of ["", hostA, "guest_name=Bob"]) {
      const page = await call("GET", "/demo", cookie);
      expect(page.status).toBe(200);
      for (const secret of [SECRET_NAME, A_TOKEN, A_PHOTO, B_PHOTO, "Party B"]) expect(page.text).not.toContain(secret);
    }
    const realPhotoPaths = [
      ["GET", `/e/demo/photos/${A_PHOTO}/thumb`],
      ["GET", `/e/demo/photos/${A_PHOTO}/display`],
      ["GET", `/e/demo/photos/${A_PHOTO}/original`],
      ["GET", `/e/demo/photos/${A_PHOTO}/comments`],
      ["POST", `/e/demo/photos/${A_PHOTO}/comments`],
      ["GET", `/e/demo/photos/${A_PHOTO}/like`],
      ["POST", `/e/demo/photos/${A_PHOTO}/like`],
      ["POST", `/e/demo/photos/${A_PHOTO}/delete`],
      ["POST", "/e/demo/photos"],
      ["POST", "/e/demo/albums"],
      ["GET", "/e/demo/slideshow/photos"],
    ];
    for (const [method, path] of realPhotoPaths) {
      const res = await call(method!, path!, hostA);
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(res.text).not.toContain(SECRET_NAME);
    }
    const zip = await call("GET", `/e/demo/photos.zip?ids=${A_PHOTO}`, hostA);
    expect(zip.text).not.toContain("original-bytes");
    await eventAUnchanged();
  });
});

describe("host A", () => {
  it("can do what the others were refused, so the denials above are real", async () => {
    const res = await call("GET", `/host/events/${aId}`, hostA);
    expect(res.status).toBe(200);
    expect(res.text).toContain(SECRET_NAME);
    expect(await call("GET", `/host/events/${aId}/edit`, hostA)).toMatchObject({ status: 200, text: expect.stringContaining(SECRET_NAME) });
    expect((await call("GET", `/e/${A_TOKEN}/photos/${A_PHOTO}/thumb`, "guest_name=Bob")).status).toBe(200);
    const list = await call("GET", `/e/${A_TOKEN}/guestbook`, "guest_name=Bob");
    expect(list.status).toBe(200);
    expect(list.text).toContain(A_MESSAGE);
    const audio = await call("GET", `/e/${A_TOKEN}/guestbook/${A_MESSAGE}/audio`, "guest_name=Bob");
    expect(audio).toMatchObject({ status: 200, text: "voice-bytes" });
    expect(await call("GET", `/e/${A_TOKEN}/logo/${A_LOGO}`, "")).toMatchObject({ status: 200, text: "logo-bytes" });
  });
});

async function stripeSignature(body: string, secret: string, timestamp = Math.floor(Date.now() / 1000)) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  return `t=${timestamp},v1=${Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function paidWebhook(eventId: number, plan: string) {
  return JSON.stringify({ type: "checkout.session.completed", data: { object: { id: `cs_access_${eventId}_${plan}`, amount_total: 6999, payment_status: "paid", metadata: { event_id: String(eventId), plan } } } });
}

function postWebhook(body: string, signature: string | null) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (signature !== null) headers["stripe-signature"] = signature;
  return exports.default.fetch(`${ORIGIN}/stripe/webhook`, { method: "POST", headers, body });
}

describe("the Stripe webhook", () => {
  it("changes no event without Stripe's signature, and a signed one changes only the event it names", async () => {
    const D_TOKEN = "5d".repeat(16);
    const D_PHOTO = "5d5d5d5d-0000-0000-0000-000000000005";
    const D_GUEST = "5d5d5d5d-0000-0000-0000-00000000005d";
    const dId = await makeEvent("access-d@example.com", "Free party D", D_TOKEN, D_PHOTO);
    await env.DB.prepare("UPDATE events SET plan = 'free' WHERE id = ?").bind(dId).run();
    await env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(dId, D_GUEST, Date.now()).run();
    await env.DB.prepare("UPDATE photos SET held = 1, guest_id = ? WHERE id = ?").bind(D_GUEST, D_PHOTO).run();
    const stateOfD = () => env.DB.prepare("SELECT plan, (SELECT held FROM photos WHERE id = ?2) AS held FROM events WHERE id = ?1").bind(dId, D_PHOTO).first();

    const body = paidWebhook(dId, "guests_500");
    const stale = Math.floor(Date.now() / 1000) - 3600;
    const refused: [string, string | null][] = [
      [body, null],
      [body, ""],
      [body, "t=1,v1=00"],
      [body, await stripeSignature(body, "whsec_wrong")],
      [body, await stripeSignature(body, "whsec_test_stub", stale)],
      [body, await stripeSignature(paidWebhook(aId, "guests_500"), "whsec_test_stub")],
      [paidWebhook(aId, "guests_500"), await stripeSignature(body, "whsec_test_stub")],
    ];
    for (const [sent, signature] of refused) {
      const res = await postWebhook(sent, signature);
      expect(res.status, String(signature)).toBe(400);
      const text = await res.text();
      expect(text).not.toContain(SECRET_NAME);
      expect(text).not.toContain("Free party D");
    }
    expect(await stateOfD()).toEqual({ plan: "free", held: 1 });
    expect((await call("GET", `/e/${D_TOKEN}/photos/${D_PHOTO}/thumb`, "guest_name=Bob")).status).toBe(404);

    const signed = await postWebhook(body, await stripeSignature(body, "whsec_test_stub"));
    expect(signed.status).toBe(204);
    expect(await signed.text()).toBe("");
    expect(await stateOfD()).toEqual({ plan: "guests_500", held: 0 });
    expect((await call("GET", `/e/${D_TOKEN}/photos/${D_PHOTO}/thumb`, "guest_name=Bob")).status).toBe(200);
    const planOfA = await env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(aId).first<{ plan: string }>();
    expect(planOfA!.plan).toBe("before_pricing");
    await eventAUnchanged();
  });
});

describe("another host's pack", () => {
  it("stays out of every page another host can open", async () => {
    await env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_access_pack', 1, 'access-pack@example.com', 'guests_250', ?)").bind(Date.now()).run();
    for (const path of ["/host", "/host/packs", "/host/packs?bought=cs_access_pack"]) {
      const page = await call("GET", path, hostB);
      expect(page.status, path).toBe(200);
      expect(page.text, path).not.toContain("prepaid event");
      expect(page.text, path).not.toContain("access-pack@example.com");
      expect(page.text, path).not.toContain('id="pack-done"');
      expect(page.text, path).not.toContain("cs_access_pack");
    }
  });

  it("can't be refunded by another host", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const res = await exports.default.fetch(`${ORIGIN}/host/packs/refund`, { method: "POST", redirect: "manual", headers: { cookie: hostB }, body: new URLSearchParams({ pack: "cs_access_pack" }) });
    expect(res.status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM pack_credits WHERE stripe_session_id = 'cs_access_pack'").first("n");
    expect(left).toBe(1);
  });
});

describe("the feedback page", () => {
  it("shows a note only to someone with its own link, and never an event or a host", async () => {
    await env.DB.prepare("INSERT INTO feedback_notes (token, kind, message, email, created_at) VALUES ('access-note', 'idea', 'Secret wish', 'access-a@example.com', ?)").bind(Date.now()).run();
    const pages = [await call("GET", "/feedback"), await call("GET", "/feedback", hostA), await call("GET", "/feedback?sent=1", hostB), await call("GET", "/feedback?sent=access-not%25", hostB)];
    for (const page of pages) {
      expect(page.status).toBe(200);
      for (const text of ["Secret wish", SECRET_NAME, "access-a@example.com"]) expect(page.text).not.toContain(text);
    }
    const own = await call("GET", "/feedback?sent=access-note");
    expect(own.text).toContain("Secret wish");
    expect(own.text).not.toContain("access-a@example.com");
  });
});

describe("the gift page", () => {
  beforeAll(async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_access_gift', 1, 'access-a@example.com', 'guests_100', 0)"),
      env.DB.prepare("INSERT INTO gifts (stripe_session_id, recipient_email, from_name, note, created_at) VALUES ('cs_access_gift', 'access-a@example.com', 'Aunt Secret', 'For A', 0)"),
    ]);
  });

  it("is open to anyone, with or without a session, and shows no event, host or gift", async () => {
    const forbidden = [SECRET_NAME, "access-a@example.com", "access-b@example.com", "Aunt Secret", "cs_access_gift", "prepaid event"];
    const pages = [
      await call("GET", "/gift"),
      await call("GET", "/gift", hostA),
      await call("GET", "/gift", hostB),
      await call("GET", "/gift?sent=%3Cscript%3EAunt%20Secret", hostB),
      await call("POST", "/gift", hostA),
    ];
    expect(pages.map((page) => page.status)).toEqual([200, 200, 200, 200, 400]);
    for (const page of pages) {
      for (const text of forbidden) expect(page.text).not.toContain(text);
      expect(page.text).not.toContain("<script>Aunt");
    }
  });

  it("shows a gift's line only to the host it was given to", async () => {
    expect((await call("GET", "/host", hostA)).text).toContain("Aunt Secret gave you an event for up to 100 guests.");
    const other = await call("GET", "/host", hostB);
    expect(other.status).toBe(200);
    expect(other.text).not.toContain("Aunt Secret");
    expect(other.text).not.toContain("gave you an event");
  });
});

describe("another host's saved logo", () => {
  it("is refused to a host with no pack and to a host with their own", async () => {
    await env.PHOTOS.put(`brands/${PACK_LOGO}`, new Uint8Array([1]));
    await env.DB.prepare("INSERT INTO host_brands (email, logo, wrapper) VALUES ('access-pack@example.com', ?, 'rose')").bind(PACK_LOGO).run();
    const savedBrand = () => env.DB.prepare("SELECT logo, wrapper FROM host_brands WHERE email = 'access-pack@example.com'").first();
    const changes = ["/host/packs/logo", "/host/packs/logo/remove", "/host/packs/colour"];
    for (const path of changes) expect((await call("POST", path, hostB)).status, path).toBe(404);
    expect((await call("GET", `/host/packs/logo/${PACK_LOGO}`, hostB)).status).toBe(404);
    const buyer = await signIn("access-pack-buyer@example.com", "access-pack-buyer-token");
    await env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_access_buyer', 1, 'access-pack-buyer@example.com', 'guests_250', 0)").run();
    expect((await call("GET", `/host/packs/logo/${PACK_LOGO}`, buyer)).status).toBe(404);
    expect((await call("POST", "/host/packs/logo/remove", buyer)).status).toBe(303);
    expect(await savedBrand()).toEqual({ logo: PACK_LOGO, wrapper: "rose" });
    expect(await env.PHOTOS.head(`brands/${PACK_LOGO}`)).not.toBeNull();
  });
});

describe("a visitor with no session", () => {
  it("is sent to sign in, or gets 404, on every host route", async () => {
    const toLogin = [
      ["GET", "/host"],
      ["POST", "/host"],
      ["POST", "/host/packs"],
      ["POST", "/host/packs/logo"],
      ["POST", "/host/packs/logo/remove"],
      ["GET", `/host/packs/logo/${PACK_LOGO}`],
      ["POST", "/host/packs/colour"],
      ["POST", "/host/packs/refund"],
      ["POST", `/host/events/${aId}/revoke`],
      ["POST", `/host/events/${aId}/faces`],
      ["POST", `/host/events/${aId}/approval`],
      ["POST", `/host/events/${aId}/flag-photos`],
      ["POST", `/host/events/${aId}/notifications`],
      ["POST", `/host/events/${aId}/notifications/status`],
      ["POST", `/host/events/${aId}/notifications/off`],
      ["POST", `/host/events/${aId}/photo-map`],
      ["POST", `/host/events/${aId}/just-me`],
      ["POST", `/host/events/${aId}/likes`],
      ["POST", `/host/events/${aId}/comments`],
      ["POST", `/host/events/${aId}/review/${A_PHOTO}/approve`],
      ["POST", `/host/events/${aId}/review/${A_PHOTO}/delete`],
      ["POST", `/host/events/${aId}/review/all/approve`],
      ["POST", `/host/events/${aId}/reports/${A_PHOTO}/keep`],
      ["POST", `/host/events/${aId}/reports/${A_PHOTO}/delete`],
      ["POST", `/host/events/${aId}/extend`],
      ["POST", `/host/events/${aId}/delete`],
      ["POST", `/host/events/${aId}/password`],
      ["POST", `/host/events/${aId}/invite-only`],
      ["POST", `/host/events/${aId}/invites`],
      ["POST", `/host/events/${aId}/invites/remove`],
      ["POST", `/host/events/${aId}/download-link`],
      ["POST", `/host/events/${aId}/challenges`],
      ["POST", `/host/events/${aId}/challenges/${aChallenge}/up`],
      ["POST", `/host/events/${aId}/challenges/${aChallenge}/down`],
      ["POST", `/host/events/${aId}/challenges/${aChallenge}/remove`],
      ["POST", `/host/events/${aId}/reveal`],
      ["POST", `/host/events/${aId}/wrapper`],
      ["POST", `/host/events/${aId}/logo`],
      ["POST", `/host/events/${aId}/logo/remove`],
      ["POST", `/host/events/${aId}/details`],
      ["POST", `/host/events/${aId}/checklist`],
      ["POST", `/host/events/${aId}/kit-line`],
      ["POST", `/host/events/${aId}/upgrade`],
      ["POST", `/host/events/${aId}/use-prepaid`],
    ];
    for (const [method, path] of toLogin) {
      const res = await call(method!, path!);
      expect(res.status, `${method} ${path}`).toBe(302);
      expect(res.location).toBe(`${ORIGIN}/login`);
    }
    expect((await call("GET", `/host/events/${aId}`)).status).toBe(404);
    const newEvent = await call("GET", "/host/new");
    expect(newEvent.status).toBe(302);
    expect(newEvent.location).toBe(`${ORIGIN}/login?next=${encodeURIComponent("/host/new")}`);
    const packs = await call("GET", "/host/packs");
    expect(packs.status).toBe(302);
    expect(packs.location).toBe(`${ORIGIN}/login?next=${encodeURIComponent("/host/packs")}`);
    const upgradeLink = await call("GET", `/host/events/${aId}/upgrade`);
    expect(upgradeLink.status).toBe(302);
    expect(upgradeLink.location).toBe(`${ORIGIN}/login?next=${encodeURIComponent(`/host/events/${aId}/upgrade`)}`);
    expect(upgradeLink.text).not.toContain(SECRET_NAME);
    await eventAUnchanged();
  });
});

describe("another guest of the same event before the reveal", () => {
  it("cannot reach a hidden photo through any route", async () => {
    const H_TOKEN = "a8".repeat(16);
    const H_PHOTO = "88888888-0000-0000-0000-000000000008";
    const id = await makeEvent("access-h@example.com", "Surprise party H", H_TOKEN, H_PHOTO);
    await env.DB.prepare("UPDATE events SET reveal_mode = 'at', reveal_at = ? WHERE id = ?").bind(Date.now() + 3600_000, id).run();
    await env.DB.prepare("UPDATE photos SET guest_id = 'a1a1a1a1-0000-0000-0000-000000000001' WHERE id = ?").bind(H_PHOTO).run();
    const bob = `guest_name=Bob; guest_id_${H_TOKEN}=b2b2b2b2-0000-0000-0000-000000000002`;
    const refused = [
      ["GET", `/e/${H_TOKEN}/photos/${H_PHOTO}/thumb`],
      ["GET", `/e/${H_TOKEN}/photos/${H_PHOTO}/display`],
      ["GET", `/e/${H_TOKEN}/photos/${H_PHOTO}/original`],
      ["GET", `/e/${H_TOKEN}/photos/${H_PHOTO}/original?download`],
      ["GET", `/e/${H_TOKEN}/photos/${H_PHOTO}/comments`],
      ["POST", `/e/${H_TOKEN}/photos/${H_PHOTO}/comments`],
      ["GET", `/e/${H_TOKEN}/photos/${H_PHOTO}/like`],
      ["POST", `/e/${H_TOKEN}/photos/${H_PHOTO}/like`],
      ["DELETE", `/e/${H_TOKEN}/photos/${H_PHOTO}/like`],
    ];
    for (const [method, path] of refused) {
      expect((await call(method!, path!, bob)).status, `${method} ${path}`).toBe(404);
    }
    const lists = [`/e/${H_TOKEN}`, `/e/${H_TOKEN}?fragment=1`, `/e/${H_TOKEN}?fragment=1&ids=${H_PHOTO}`, `/e/${H_TOKEN}/photos.zip`, `/e/${H_TOKEN}/photos.zip?ids=${H_PHOTO}`, `/e/${H_TOKEN}/slideshow`, `/e/${H_TOKEN}/slideshow/photos`];
    for (const path of lists) {
      const res = await call("GET", path, bob);
      expect(res.status, path).toBe(200);
      expect(res.text, path).not.toContain(H_PHOTO);
      expect(res.text, path).not.toContain(H_PHOTO.slice(0, 8));
    }
    const found = await exports.default.fetch(`${ORIGIN}/e/${H_TOKEN}/photos.zip`, { method: "POST", headers: { cookie: bob }, body: new URLSearchParams({ ids: H_PHOTO }) });
    expect(found.status).toBe(200);
    expect(await found.text()).not.toContain(H_PHOTO.slice(0, 8));
    const ann = `guest_name=Ann; guest_id_${H_TOKEN}=a1a1a1a1-0000-0000-0000-000000000001`;
    expect((await call("GET", `/e/${H_TOKEN}/photos/${H_PHOTO}/thumb`, ann)).status).toBe(200);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM comments JOIN photos ON photos.id = comments.photo_id WHERE photos.event_id = ?").bind(id).first()).toEqual({ n: 0 });
  });
});

describe("a guest with the link of a password-protected event", () => {
  it("is refused on every event route until they enter the password", async () => {
    for (const [method, path] of eventPaths(C_TOKEN, C_PHOTO)) {
      const res = await call(method!, path!, "guest_name=Bob");
      expect(res.status, `${method} ${path}`).toBe(401);
      expect(res.text, `${method} ${path}`).not.toContain(C_PHOTO);
    }
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(cId).first()).toEqual({ n: 1 });
  });
});

describe("a guest with only the plain link of an invite-only event", () => {
  it("gets 404 on every event route and never sees the photo", async () => {
    const G_TOKEN = "97".repeat(16);
    const G_PHOTO = "99999999-0000-0000-0000-000000000009";
    const id = await makeEvent("access-g@example.com", "Invite party G", G_TOKEN, G_PHOTO);
    await env.DB.prepare("UPDATE events SET invite_only = 1 WHERE id = ?").bind(id).run();
    const paths = [...eventPaths(G_TOKEN, G_PHOTO), ["GET", `/e/${G_TOKEN}/manifest.webmanifest`], ["GET", `/e/${G_TOKEN}/invite-link`]];
    for (const [method, path] of paths) {
      const res = await call(method!, path!, "guest_name=Bob");
      const isEmailPage = method === "GET" && path === `/e/${G_TOKEN}`;
      expect(res.status, `${method} ${path}`).toBe(isEmailPage ? 200 : 404);
      expect(res.text, `${method} ${path}`).not.toContain(G_PHOTO);
      expect(res.text, `${method} ${path}`).not.toContain("Invite party G");
    }
    const sent = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const request = await call("POST", `/e/${G_TOKEN}/invite-link`, "");
    expect(request.status).toBe(200);
    expect(request.text).not.toContain(G_PHOTO);
    sent.mockRestore();
    expect((await call("POST", `/e/${UNKNOWN_TOKEN}/invite-link`, "")).status).toBe(404);
    expect((await call("POST", `/e/${A_TOKEN}/invite-link`, "")).status).toBe(404);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(id).first()).toEqual({ n: 1 });
  });
});

describe("a link that no longer works", () => {
  const D_TOKEN = "d4".repeat(16);
  const D_PHOTO = "dddddddd-0000-0000-0000-000000000004";
  const E_TOKEN = "e5".repeat(16);
  const E_PHOTO = "eeeeeeee-0000-0000-0000-000000000005";
  const F_TOKEN = "f6".repeat(16);

  async function expectGone(token: string, photo: string) {
    const paths = [
      ...eventPaths(token, photo),
      ["GET", `/e/${token}/manifest.webmanifest`],
      ["POST", `/e/${token}/password`],
    ];
    for (const [method, path] of paths) {
      const res = await call(method!, path!, "guest_name=Bob");
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(res.text, `${method} ${path}`).not.toContain(photo);
    }
  }

  it("gets 404 on every event route once the host revokes it", async () => {
    const id = await makeEvent("access-d@example.com", "Party D", D_TOKEN, D_PHOTO);
    const hostD = await signIn("access-d@example.com", "tok-access-d");
    expect((await call("GET", `/e/${D_TOKEN}/photos/${D_PHOTO}/thumb`, "guest_name=Bob")).status).toBe(200);
    expect((await call("POST", `/host/events/${id}/revoke`, hostD)).status).toBe(303);
    await expectGone(D_TOKEN, D_PHOTO);
  });

  it("gets 404 on every event route once the event has expired", async () => {
    const id = await makeEvent("access-e@example.com", "Party E", E_TOKEN, E_PHOTO);
    expect((await call("GET", `/e/${E_TOKEN}/photos/${E_PHOTO}/thumb`, "guest_name=Bob")).status).toBe(200);
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, id).run();
    await expectGone(E_TOKEN, E_PHOTO);
  });

  it("gets 404 from the emailed zip link once the event has expired", async () => {
    const G_TOKEN = "a7".repeat(16);
    const id = await makeEvent("access-g@example.com", "Party G", "a7".repeat(16), "aaaaaaaa-0000-0000-0000-000000000007");
    await env.DB.prepare("UPDATE events SET download_token = ? WHERE id = ?").bind(G_TOKEN, id).run();
    expect((await call("GET", `/download/${G_TOKEN}.zip`, "")).status).toBe(200);
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, id).run();
    const res = await call("GET", `/download/${G_TOKEN}.zip`, "");
    expect(res.status).toBe(404);
    expect(res.text).not.toContain("Party G");
  });

  it("gets 404 for an expired password-protected event, not a password prompt", async () => {
    const id = await makeEvent("access-f@example.com", "Party F", F_TOKEN, "ffffffff-0000-0000-0000-000000000006");
    await env.DB.prepare("UPDATE events SET password_hash = 'x', password_salt = 'y', expires_at = ? WHERE id = ?").bind(Date.now() - 1000, id).run();
    expect((await call("GET", `/e/${F_TOKEN}`, "guest_name=Bob")).status).toBe(404);
  });
});
