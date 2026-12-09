import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import source from "../src/index.ts?raw";

const ORIGIN = "https://example.com";
const UNKNOWN_TOKEN = "0".repeat(32);
const A_TOKEN = "a1".repeat(16);
const B_TOKEN = "b2".repeat(16);
const A_PHOTO = "aaaaaaaa-0000-0000-0000-000000000001";
const B_PHOTO = "bbbbbbbb-0000-0000-0000-000000000002";
const SECRET_NAME = "Secret party of host A";

const COVERED_ROUTES = [
  "GET /health",
  "GET /login",
  "POST /login",
  "GET /login/verify",
  "GET /host",
  "GET /host/new",
  "POST /host",
  "POST /logout",
  "HOST_EVENT_PATH_PATTERN",
  "REVOKE_PATH_PATTERN",
  "FACES_PATH_PATTERN",
  "EXTEND_PATH_PATTERN",
  "EVENT_PATH_PATTERN",
  "PHOTO_DELETE_PATH_PATTERN",
  "ALBUMS_PATH_PATTERN",
  "COMMENTS_PATH_PATTERN",
  "COMMENT_DELETE_PATH_PATTERN",
  "LIKE_PATH_PATTERN",
  "PHOTO_FILE_PATH_PATTERN",
  "ZIP_PATH_PATTERN",
];

let aId = 0;
let bId = 0;
let aComment = 0;
let aAlbum = 0;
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
  return row!.id;
}

beforeAll(async () => {
  aId = await makeEvent("access-a@example.com", SECRET_NAME, A_TOKEN, A_PHOTO);
  bId = await makeEvent("access-b@example.com", "Party B", B_TOKEN, B_PHOTO);
  const comment = await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (?, ?, ?, ?) RETURNING id")
    .bind(A_PHOTO, "Ann", "hello", Date.now())
    .first<{ id: number }>();
  aComment = comment!.id;
  const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, ?, ?) RETURNING id")
    .bind(aId, "Ceremony", Date.now())
    .first<{ id: number }>();
  aAlbum = album!.id;
  hostA = await signIn("access-a@example.com", "tok-access-a");
  hostB = await signIn("access-b@example.com", "tok-access-b");
});

async function call(method: string, path: string, cookie = "") {
  const isForm = path.startsWith("/host");
  const res = await exports.default.fetch(`${ORIGIN}${path}`, {
    method,
    headers: { cookie, "content-type": isForm ? "application/x-www-form-urlencoded" : "application/json" },
    body: method === "GET" ? undefined : isForm ? "faces=1&name=x&date=2026-06-01" : JSON.stringify({ name: "x", body: "x" }),
    redirect: "manual",
  });
  return { status: res.status, location: res.headers.get("location"), text: await res.text() };
}

async function eventAUnchanged() {
  const event = await env.DB.prepare("SELECT share_token, extended, faces_enabled FROM events WHERE id = ?")
    .bind(aId)
    .first<{ share_token: string; extended: number; faces_enabled: number }>();
  expect(event).toEqual({ share_token: A_TOKEN, extended: 0, faces_enabled: 0 });
  const counts = await env.DB.prepare(
    "SELECT (SELECT COUNT(*) FROM photos WHERE event_id = ?1) AS photos, (SELECT COUNT(*) FROM comments WHERE photo_id = ?2) AS comments, (SELECT COUNT(*) FROM likes WHERE photo_id = ?2) AS likes, (SELECT name FROM albums WHERE id = ?3) AS album",
  )
    .bind(aId, A_PHOTO, aAlbum)
    .first();
  expect(counts).toEqual({ photos: 1, comments: 1, likes: 0, album: "Ceremony" });
  expect(await env.PHOTOS.head(`events/${aId}/${A_PHOTO}/original`)).not.toBeNull();
}

describe("route inventory", () => {
  it("covers every route the Worker serves", () => {
    const exactRoutes = [...source.matchAll(/route === "([A-Z]+ \/[^"]*)"/g)].map((m) => m[1]!);
    const patterns = [...source.matchAll(/const ([A-Z_]+_PATH_PATTERN) =/g)].map((m) => m[1]!);
    expect([...exactRoutes, ...patterns].sort()).toEqual([...COVERED_ROUTES].sort());
  });
});

describe("a stranger without the event link", () => {
  const paths = () => [
    ["GET", `/e/${UNKNOWN_TOKEN}`],
    ["POST", `/e/${UNKNOWN_TOKEN}/name`],
    ["POST", `/e/${UNKNOWN_TOKEN}/photos`],
    ["GET", `/e/${UNKNOWN_TOKEN}/photos.zip`],
    ["GET", `/e/${UNKNOWN_TOKEN}/photos/${A_PHOTO}/thumb`],
    ["GET", `/e/${UNKNOWN_TOKEN}/photos/${A_PHOTO}/original`],
    ["GET", `/e/${UNKNOWN_TOKEN}/photos/${A_PHOTO}/comments`],
    ["POST", `/e/${UNKNOWN_TOKEN}/photos/${A_PHOTO}/comments`],
    ["POST", `/e/${UNKNOWN_TOKEN}/photos/${A_PHOTO}/comments/${aComment}/delete`],
    ["POST", `/e/${UNKNOWN_TOKEN}/photos/${A_PHOTO}/like`],
    ["POST", `/e/${UNKNOWN_TOKEN}/photos/${A_PHOTO}/delete`],
    ["POST", `/e/${UNKNOWN_TOKEN}/albums`],
    ["POST", `/e/${UNKNOWN_TOKEN}/albums/${aAlbum}/rename`],
    ["POST", `/e/${UNKNOWN_TOKEN}/albums/${aAlbum}/delete`],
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
    ["GET", `/e/${B_TOKEN}/photos/${A_PHOTO}/original`],
    ["GET", `/e/${B_TOKEN}/photos/${A_PHOTO}/comments`],
    ["POST", `/e/${B_TOKEN}/photos/${A_PHOTO}/comments`],
    ["POST", `/e/${B_TOKEN}/photos/${A_PHOTO}/like`],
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
    const zip = await call("GET", `/e/${B_TOKEN}/photos.zip`, "guest_name=Bob");
    expect(zip.status).toBe(200);
    expect(zip.text).not.toContain(A_PHOTO);
  });

  it("cannot do host-only actions on event A even with its link", async () => {
    const hostOnly = [
      ["POST", `/e/${A_TOKEN}/photos/${A_PHOTO}/delete`],
      ["POST", `/e/${A_TOKEN}/photos/${A_PHOTO}/comments/${aComment}/delete`],
      ["POST", `/e/${A_TOKEN}/albums`],
      ["POST", `/e/${A_TOKEN}/albums/${aAlbum}/rename`],
      ["POST", `/e/${A_TOKEN}/albums/${aAlbum}/delete`],
    ];
    for (const [method, path] of hostOnly) {
      expect((await call(method!, path!, "guest_name=Bob")).status, `${method} ${path}`).toBe(403);
    }
    await eventAUnchanged();
  });
});

describe("host B", () => {
  it("cannot open or change host A's event", async () => {
    const hostRoutes = [
      ["GET", `/host/events/${aId}`],
      ["POST", `/host/events/${aId}/revoke`],
      ["POST", `/host/events/${aId}/faces`],
      ["POST", `/host/events/${aId}/extend`],
    ];
    for (const [method, path] of hostRoutes) {
      const res = await call(method!, path!, hostB);
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(res.text).not.toContain(SECRET_NAME);
    }
    const list = await call("GET", "/host", hostB);
    expect(list.text).not.toContain(SECRET_NAME);
    expect(list.text).not.toContain(A_TOKEN);
    await eventAUnchanged();
  });

  it("cannot use event B's host powers on event A's photos", async () => {
    expect((await call("POST", `/e/${B_TOKEN}/photos/${A_PHOTO}/delete`, hostB)).status).toBe(404);
    expect((await call("POST", `/e/${B_TOKEN}/photos/${A_PHOTO}/comments/${aComment}/delete`, hostB)).status).toBe(404);
    expect((await call("POST", `/e/${B_TOKEN}/albums/${aAlbum}/rename`, hostB)).status).toBe(404);
    expect((await call("POST", `/e/${B_TOKEN}/albums/${aAlbum}/delete`, hostB)).status).toBe(404);
    await eventAUnchanged();
  });

});

describe("host A", () => {
  it("can do what the others were refused, so the denials above are real", async () => {
    const res = await call("GET", `/host/events/${aId}`, hostA);
    expect(res.status).toBe(200);
    expect(res.text).toContain(SECRET_NAME);
    expect((await call("GET", `/e/${A_TOKEN}/photos/${A_PHOTO}/thumb`, "guest_name=Bob")).status).toBe(200);
  });
});

describe("a visitor with no session", () => {
  it("is sent to sign in, or gets 404, on every host route", async () => {
    const toLogin = [
      ["GET", "/host"],
      ["GET", "/host/new"],
      ["POST", "/host"],
      ["POST", `/host/events/${aId}/revoke`],
      ["POST", `/host/events/${aId}/faces`],
      ["POST", `/host/events/${aId}/extend`],
    ];
    for (const [method, path] of toLogin) {
      const res = await call(method!, path!);
      expect(res.status, `${method} ${path}`).toBe(302);
      expect(res.location).toBe(`${ORIGIN}/login`);
    }
    expect((await call("GET", `/host/events/${aId}`)).status).toBe(404);
    await eventAUnchanged();
  });
});
