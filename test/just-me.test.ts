import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { signedGuestCookie } from "./guest-cookie";
import { imageOfSize } from "./fake-images";

const ORIGIN = "https://example.com";
const TOKEN = "e5".repeat(16);
const HOST = "session=s-just-me";
const GUEST = "guest_name=Ann";
const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });
const form = (body: string) => new Blob([body], { type: "application/x-www-form-urlencoded" });

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function call(method: string, path: string, cookie: string, body: BodyInit | null = null) {
  return exports.default.fetch(`${ORIGIN}${path}`, { method, headers: { cookie }, body, redirect: "manual" });
}

async function upload(cookie: string) {
  const body = new FormData();
  body.append("original", jpeg(7));
  body.append("thumb", jpeg(3));
  return call("POST", `/e/${TOKEN}/photos`, `${cookie}; ${await signedGuestCookie(TOKEN, crypto.randomUUID())}`, body);
}

async function setup() {
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash("s-just-me"), "justme@example.com", Date.now() + 3600_000)
    .run();
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(share_token) DO UPDATE SET just_me = 0 RETURNING id")
    .bind("justme@example.com", "Hike", "2026-06-01", TOKEN, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

describe("Just me mode", () => {
  it("defaults to everyone and can be switched from settings", async () => {
    const id = await setup();
    expect((await upload(GUEST)).status).toBe(201);

    expect((await call("POST", `/host/events/${id}/just-me`, HOST, form("just_me=1"))).status).toBe(303);
    expect((await upload(GUEST)).status).toBe(403);

    await call("POST", `/host/events/${id}/just-me`, HOST, form(""));
    expect((await upload(GUEST)).status).toBe(201);
  });

  it("creates a Just me event from the create form", async () => {
    await setup();
    const res = await call("POST", "/host", HOST, form("name=Trip&date=2026-07-01&mode=just-me"));
    expect(res.status).toBe(303);
    const row = await env.DB.prepare("SELECT just_me FROM events WHERE name = 'Trip'").first<{ just_me: number }>();
    expect(row!.just_me).toBe(1);
  });

  it("rejects uploads from non-hosts, accepts the host, and keeps likes and comments working", async () => {
    const id = await setup();
    await call("POST", `/host/events/${id}/just-me`, HOST, form("just_me=1"));

    const rejected = await upload(GUEST);
    expect(rejected.status).toBe(403);
    expect(await rejected.text()).toContain("Only the host");

    const hosted = await upload(HOST);
    expect(hosted.status).toBe(201);
    const { id: photo } = (await hosted.json()) as { id: string };

    const like = await call("POST", `/e/${TOKEN}/photos/${photo}/like`, GUEST);
    expect(like.status).toBeLessThan(300);
    const comment = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/photos/${photo}/comments`, { method: "POST", headers: { cookie: `${GUEST}; ${await signedGuestCookie(TOKEN, crypto.randomUUID())}`, "content-type": "application/json" }, body: JSON.stringify({ body: "Wow" }) });
    expect(comment.status).toBeLessThan(300);
  });

  it("hides upload controls and the Mine tab from viewers but not the host", async () => {
    const id = await setup();
    await call("POST", `/host/events/${id}/just-me`, HOST, form("just_me=1"));

    const guestPage = await (await call("GET", `/e/${TOKEN}`, GUEST)).text();
    expect(guestPage).not.toContain('class="tab needs-photos" data-album="mine"');
    expect(guestPage).toContain("<h2>No photos yet</h2>");
    expect(guestPage).toContain("Photos will appear here.");
    expect(guestPage).not.toContain("yellow button");
    expect(guestPage).toContain('id="add" aria-label="Add photos or videos" hidden');

    const hostPage = await (await call("GET", `/e/${TOKEN}`, HOST)).text();
    expect(hostPage).toContain('class="tab needs-photos" data-album="mine"');
    expect(hostPage).toContain('id="add" aria-label="Add photos or videos">');
    expect(hostPage).toContain('id="host-share-link"');
    expect(hostPage).toContain('id="host-show-qr"');
    expect(guestPage).not.toContain(`id="host-share"`);
    expect(guestPage).not.toContain(`<dialog id="host-qr-sheet"`);
  });

  it("words the print cards and slideshow QR for viewing in Just me mode only", async () => {
    const id = await setup();
    const cards = () => call("GET", `/host/events/${id}/cards`, HOST).then((r) => r.text());
    const slideshow = () => call("GET", `/e/${TOKEN}/slideshow`, HOST).then((r) => r.text());

    expect(await cards()).toContain("Scan to add your photos");
    expect(await slideshow()).toContain("Scan to add your photos");

    await call("POST", `/host/events/${id}/just-me`, HOST, form("just_me=1"));
    expect(await cards()).toContain("Scan to see the photos");
    expect(await cards()).not.toContain("Scan to add your photos");
    expect(await slideshow()).toContain("Scan to see the photos");
    expect(await slideshow()).not.toContain("Scan to add your photos");
  });
});
