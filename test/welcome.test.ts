import { textWithCss } from "./stylesheet";
import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function setup(token: string) {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(`s-${token}`), "host@example.com", Date.now() + 3600_000)
    .run();
  const event = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind("host@example.com", "Party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  const body = new FormData();
  body.append("original", jpeg(7));
  body.append("thumb", jpeg(3));
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
  return { eventId: event!.id, photo: ((await res.json()) as { id: string }).id, host: `session=s-${token}` };
}

const save = (eventId: number, cookie: string, fields: Record<string, string>) =>
  exports.default.fetch(`${ORIGIN}/host/events/${eventId}/welcome`, {
    method: "POST",
    headers: { cookie },
    body: new URLSearchParams(fields),
    redirect: "manual",
  });

const guestPage = async (token: string) => textWithCss(await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Bob" } }));
const joinPage = async (token: string) => textWithCss(await exports.default.fetch(`${ORIGIN}/e/${token}`));

describe("cover photo list", () => {
  it("pages the host's own approved photos and refuses others", async () => {
    const { eventId, photo, host } = await setup("d5".repeat(16));
    const get = (cookie: string, query = "") =>
      exports.default.fetch(`${ORIGIN}/host/events/${eventId}/cover-photos${query}`, { headers: { cookie } });
    expect(await (await get(host)).json()).toEqual({ ids: [photo], names: ["Ann"], more: false });
    expect(await (await get(host, "?offset=1")).json()).toEqual({ ids: [], names: [], more: false });
    expect((await get("")).status).toBe(404);
  });
});

describe("first paint", () => {
  it("decides welcome dismissal and the album from the hash before the grid is drawn", async () => {
    const { eventId, host } = await setup("e7".repeat(16));
    await save(eventId, host, { note: "Hi all" });
    const page = await guestPage("e7".repeat(16));
    const grid = page.indexOf('<div id="grid">');
    expect(page).toContain("@view-transition { navigation: auto; }");
    expect(page.indexOf('classList.add("welcome-dismissed")')).toBeGreaterThan(page.indexOf('id="welcome"'));
    expect(page.indexOf('id = "pre-album"')).toBeGreaterThan(-1);
    expect(page.indexOf('id = "pre-album"')).toBeLessThan(grid);
  });
});

describe("cover photo and welcome note", () => {
  it("shows the cover and an escaped note with line breaks to guests", async () => {
    const token = "c1".repeat(16);
    const { eventId, photo, host } = await setup(token);
    const withoutCover = await guestPage(token);
    expect(withoutCover).not.toContain('id="cover-open"');
    expect(withoutCover).not.toContain('id="cover-view"');
    expect((await save(eventId, host, { note: "Hi <b>all</b>\nAdd photos", cover: photo })).status).toBe(303);
    const page = await guestPage(token);
    expect(page).toContain(`aria-label="Open the cover photo"><img src="/e/${token}/photos/${photo}/thumb"`);
    expect(page).toMatch(new RegExp(`<dialog id="cover-view"[^>]*>.*<img src="/e/${token}/photos/${photo}/display"[^>]*loading="lazy"`, "s"));
    expect(page).toContain("Hi &#60;b&#62;all&#60;/b&#62;<br>Add photos");
  });

  it("puts the cover in the header beside the name, never as a banner over the photos, and the note unboxed", async () => {
    const token = "c7".repeat(16);
    const { eventId, photo, host } = await setup(token);
    await save(eventId, host, { note: "Hello", cover: photo });
    const page = await guestPage(token);
    const band = page.slice(page.indexOf("<header"), page.indexOf("</header>"));
    expect(band.indexOf('id="cover-open"')).toBeGreaterThan(0);
    expect(band.indexOf('id="cover-open"')).toBeLessThan(band.indexOf("<h1"));
    expect(page).not.toContain('<img class="event-cover"');
    expect(page).not.toMatch(/class="[^"]*(cover-overlay|overlay)[^"]*"/);
    const welcomeRule = page.match(/\.welcome \{[^}]*\}/)![0];
    expect(welcomeRule).not.toContain("border");
    const coverRule = (await joinPage(token)).match(/body\.event > \.event-cover \{[^}]*\}/)![0];
    expect(coverRule).toContain("border-radius: 0");
    expect(coverRule).toContain("aspect-ratio: 4 / 3");
    expect(await joinPage(token)).toContain("min-width: 900px) { body.event > .event-cover { aspect-ratio: 21 / 9; }");
  });

  it("shows the host a character count out of 280 under the note", async () => {
    const { eventId, host } = await setup("c9".repeat(16));
    await save(eventId, host, { note: "Hello" });
    const page = await textWithCss(await exports.default.fetch(`${ORIGIN}/host/events/${eventId}`, { headers: { cookie: host } }));
    expect(page).toMatch(/class="note char-count"[^>]*>\s*5 \/ 280/);
    expect(page).not.toContain("Up to 280 characters");
  });

  it("lets only the host of the event save, and rejects long notes", async () => {
    const token = "c2".repeat(16);
    const { eventId, photo, host } = await setup(token);
    expect((await save(eventId, "guest_name=Ann", { note: "x", cover: photo })).status).toBe(302);
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash("other"), "other@example.com", Date.now() + 3600_000)
      .run();
    expect((await save(eventId, "session=other", { note: "x" })).status).toBe(404);
    expect((await save(eventId, host, { note: "x".repeat(281) })).status).toBe(400);
    const row = await env.DB.prepare("SELECT welcome_note FROM events WHERE id = ?").bind(eventId).first<{ welcome_note: string | null }>();
    expect(row!.welcome_note).toBeNull();
  });

  it("ignores a cover from another event and clears it when the photo is deleted", async () => {
    const token = "c3".repeat(16);
    const other = await setup("c4".repeat(16));
    const { eventId, photo, host } = await setup(token);
    await save(eventId, host, { note: "", cover: other.photo });
    const cover = () => env.DB.prepare("SELECT cover_photo_id AS c FROM events WHERE id = ?").bind(eventId).first<{ c: string | null }>();
    expect((await cover())!.c).toBeNull();
    await save(eventId, host, { note: "", cover: photo });
    expect((await cover())!.c).toBe(photo);
    await exports.default.fetch(`${ORIGIN}/e/${token}/photos/${photo}/delete`, { method: "POST", headers: { cookie: host } });
    expect((await cover())!.c).toBeNull();
  });
});
