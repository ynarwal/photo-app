import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runDigests, runRecaps } from "../src/index";
import { signedGuestCookie } from "./guest-cookie";
import { imageBytes, imageOfSize } from "./fake-images";

const ORIGIN = "https://example.com";
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ANN_ID = "aaaaaaaa-1111-1111-1111-111111111111";
const BOB_ID = "bbbbbbbb-2222-2222-2222-222222222222";

afterEach(() => vi.restoreAllMocks());

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

function call(method: string, path: string, cookie: string, body: BodyInit | null = null) {
  return exports.default.fetch(`${ORIGIN}${path}`, { method, headers: { cookie }, body, redirect: "manual" });
}

const form = (body: string) => new Blob([body], { type: "application/x-www-form-urlencoded" });
const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

async function setup(token: string) {
  const email = `reveal-${token.slice(0, 4)}@example.com`;
  const session = `s-reveal-${token.slice(0, 4)}`;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash(session), email, Date.now() + HOUR).run();
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind(email, "Surprise party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  const host = `session=${session}`;
  const ann = `guest_name=Ann; ${await signedGuestCookie(token, ANN_ID)}`;
  const bob = `guest_name=Bob; ${await signedGuestCookie(token, BOB_ID)}`;
  const upload = async (cookie: string) => {
    const body = new FormData();
    body.append("original", new File([imageBytes("image/jpeg", new TextEncoder().encode(cookie))], "a.jpg", { type: "image/jpeg" }));
    body.append("thumb", jpeg(3));
    body.append("display", jpeg(5));
    const res = await call("POST", `/e/${token}/photos`, cookie, body);
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: string }).id;
  };
  const annPhoto = await upload(ann);
  const bobPhoto = await upload(bob);
  const setReveal = (body: string) => call("POST", `/host/events/${row!.id}/reveal`, host, form(body));
  return { eventId: row!.id, host, ann, bob, annPhoto, bobPhoto, setReveal };
}

async function text(path: string, cookie: string) {
  return (await call("GET", path, cookie)).text();
}

async function zipText(path: string, cookie: string) {
  return new TextDecoder("latin1").decode(await (await call("GET", path, cookie)).arrayBuffer());
}

function photoPaths(token: string, photo: string) {
  const base = `/e/${token}/photos/${photo}`;
  return [`${base}/thumb`, `${base}/display`, `${base}/original`, `${base}/original?download`, `${base}/comments`];
}

async function expectSees(token: string, cookie: string, photo: string, sees: boolean) {
  const status = sees ? 200 : 404;
  for (const path of photoPaths(token, photo)) expect((await call("GET", path, cookie)).status, path).toBe(status);
  const uploader = await env.DB.prepare("SELECT guest_name FROM photos WHERE id = ?").bind(photo).first<string>("guest_name");
  const views = [
    `/e/${token}`,
    `/e/${token}?fragment=1`,
    `/e/${token}?sort=oldest`,
    `/e/${token}?by=${uploader}`,
    `/e/${token}?fragment=1&by=${uploader}`,
    `/e/${token}/slideshow/photos`,
  ];
  for (const path of views) expect((await text(path, cookie)).includes(photo), path).toBe(sees);
  for (const path of [`/e/${token}/photos.zip`, `/e/${token}/photos.zip?ids=${photo}`]) {
    expect((await zipText(path, cookie)).includes(photo.slice(0, 8)), path).toBe(sees);
  }
}

describe("surprise reveal", () => {
  it("shows everyone’s photos right away by default", async () => {
    const token = "e1".repeat(16);
    const { bob, annPhoto } = await setup(token);
    await expectSees(token, bob, annPhoto, true);
    expect(await text(`/e/${token}`, bob)).not.toContain('id="reveal"');
  });

  it("hides other guests' photos on every route until the time the host picks, then shows them", async () => {
    const token = "e2".repeat(16);
    const { eventId, host, ann, bob, annPhoto, bobPhoto, setReveal } = await setup(token);
    const at = Date.now() + 2 * HOUR;
    expect((await setReveal(`reveal=at&reveal_at=${at}`)).status).toBe(303);
    expect(await env.DB.prepare("SELECT reveal_mode, reveal_at FROM events WHERE id = ?").bind(eventId).first()).toEqual({ reveal_mode: "at", reveal_at: at });

    await expectSees(token, bob, annPhoto, false);
    await expectSees(token, ann, bobPhoto, false);
    await expectSees(token, "guest_name=Cleo", annPhoto, false);
    await expectSees(token, bob, bobPhoto, true);
    await expectSees(token, ann, annPhoto, true);
    await expectSees(token, host, annPhoto, true);
    await expectSees(token, host, bobPhoto, true);

    expect((await call("POST", `/e/${token}/photos/${annPhoto}/like`, bob)).status).toBe(404);
    expect((await call("DELETE", `/e/${token}/photos/${annPhoto}/like`, bob)).status).toBe(404);
    const bobMine = await text(`/e/${token}?fragment=1&mine=1`, bob);
    expect(bobMine).toContain(bobPhoto);
    expect(bobMine).not.toContain(annPhoto);
    const comment = await call("POST", `/e/${token}/photos/${annPhoto}/comments`, bob, JSON.stringify({ body: "hi" }));
    expect(comment.status).toBe(404);

    const bobPage = await text(`/e/${token}`, bob);
    expect(bobPage).toContain("Everyone’s photos appear");
    expect(bobPage).toContain(`<time datetime="${new Date(at).toISOString()}"`);
    expect(bobPage).toContain("1 photo from other guests so far.");
    expect(bobPage).not.toContain('value="Ann"');
    expect(await text(`/e/${token}`, host)).toContain("Guests see each other’s photos");

    for (const cookie of [host, bob]) {
      const slideshow = await text(`/e/${token}/slideshow`, cookie);
      expect(slideshow).toContain(`data-reveal-at="${at}"`);
      expect(slideshow).toContain("Everyone’s photos appear");
      expect(slideshow).not.toContain('id="stage"');
    }

    await env.DB.prepare("UPDATE events SET reveal_at = ? WHERE id = ?").bind(Date.now() - 1000, eventId).run();
    await expectSees(token, bob, annPhoto, true);
    await expectSees(token, ann, bobPhoto, true);
    expect((await call("POST", `/e/${token}/photos/${annPhoto}/like`, bob)).status).toBe(200);
    expect(await text(`/e/${token}`, bob)).not.toContain('id="reveal"');
    expect(await text(`/e/${token}/slideshow`, host)).toContain('id="stage"');
  });

  it("never shows other guests' photos with Only me, even with an old reveal time", async () => {
    const token = "e3".repeat(16);
    const { eventId, host, bob, annPhoto, bobPhoto, setReveal } = await setup(token);
    expect((await setReveal("reveal=never")).status).toBe(303);
    await env.DB.prepare("UPDATE events SET reveal_at = ? WHERE id = ?").bind(Date.now() - DAY, eventId).run();

    await expectSees(token, bob, annPhoto, false);
    await expectSees(token, bob, bobPhoto, true);
    await expectSees(token, host, annPhoto, true);
    expect(await text(`/e/${token}`, bob)).toContain("The hosts are collecting everyone’s photos.");
    expect(await text(`/e/${token}/slideshow`, host)).toContain("The hosts are collecting everyone’s photos");

    expect((await setReveal("reveal=now")).status).toBe(303);
    await expectSees(token, bob, annPhoto, true);
  });

  it("tells an open slideshow when the host hides photos again", async () => {
    const token = "ea".repeat(16);
    const { host, annPhoto, bobPhoto, setReveal } = await setup(token);
    const cleo = "guest_name=Cleo";
    const feed = async (cookie: string) => (await call("GET", `/e/${token}/slideshow/photos`, cookie)).json<{ ids: string[]; revealed: boolean; reveal: { mode: string; at?: number } }>();

    const open = await feed(cleo);
    expect(open.ids).toEqual([annPhoto, bobPhoto]);
    expect(open.revealed).toBe(true);

    const at = Date.now() + 2 * HOUR;
    await setReveal(`reveal=at&reveal_at=${at}`);
    const timed = await feed(cleo);
    expect(timed.ids).toEqual([]);
    expect(timed.revealed).toBe(false);
    expect(timed.reveal).toEqual({ mode: "at", at });
    expect((await feed(host)).revealed).toBe(false);

    await setReveal("reveal=never");
    const hidden = await feed(cleo);
    expect(hidden.ids).toEqual([]);
    expect(hidden.revealed).toBe(false);
    expect(hidden.reveal.mode).toBe("never");

    await setReveal("reveal=now");
    expect((await feed(cleo)).ids).toEqual([annPhoto, bobPhoto]);
  });

  it("keeps the host’s cover photo and highlights from guests who didn’t take them until the reveal", async () => {
    const token = "e6".repeat(16);
    const { eventId, host, ann, bob, annPhoto, setReveal } = await setup(token);
    await env.DB.prepare("UPDATE events SET cover_photo_id = ? WHERE id = ?").bind(annPhoto, eventId).run();
    expect((await call("POST", `/e/${token}/photos/${annPhoto}/star`, host)).status).toBe(200);
    expect((await setReveal(`reveal=at&reveal_at=${Date.now() + DAY}`)).status).toBe(303);

    expect(await text(`/e/${token}`, bob)).not.toContain(annPhoto);
    expect(await text(`/e/${token}`, ann)).toContain(`/photos/${annPhoto}/display`);
    expect(await text(`/e/${token}`, ann)).toContain('data-starred="1"');

    await env.DB.prepare("UPDATE events SET reveal_at = ? WHERE id = ?").bind(Date.now() - 1000, eventId).run();
    const bobPage = await text(`/e/${token}`, bob);
    expect(bobPage).toContain(`/photos/${annPhoto}/display`);
    expect(bobPage).toContain('data-starred="1"');
  });

  it("never sends digests or recaps with Only me", async () => {
    const token = "e7".repeat(16);
    const { eventId, annPhoto, setReveal } = await setup(token);
    await env.DB.prepare("UPDATE photos SET starred_at = ? WHERE id = ?").bind(Date.now(), annPhoto).run();
    await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, guest_id, token, created_at, last_sent_at) VALUES (?, 'bob@example.com', ?, ?, 0, 0)")
      .bind(eventId, BOB_ID, "7".repeat(32))
      .run();
    expect((await setReveal("reveal=never")).status).toBe(303);
    const sent = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    await runDigests(env, Date.now() + 30 * DAY);
    await runRecaps(env, Date.parse("2026-06-01") + 30 * DAY);
    expect(sent).not.toHaveBeenCalled();
  });

  it("doesn’t promise view-only guests of a Just me event their own photos", async () => {
    const token = "e8".repeat(16);
    const { eventId, setReveal } = await setup(token);
    await env.DB.prepare("UPDATE events SET just_me = 1 WHERE id = ?").bind(eventId).run();
    expect((await setReveal("reveal=never")).status).toBe(303);
    const page = await text(`/e/${token}`, "guest_name=Cleo");
    expect(page).toContain("The host is keeping these photos private.");
    const invitation = "Make a page like this for your own event.";
    expect(page).toContain(invitation);
    expect(page.replace(invitation, "")).not.toContain("your own");
  });

  it("rejects a reveal choice it can’t read and keeps the old one", async () => {
    const token = "e4".repeat(16);
    const { eventId, setReveal } = await setup(token);
    for (const body of ["", "reveal=later", "reveal=at", "reveal=at&reveal_at=", "reveal=at&reveal_at=soon", "reveal=at&reveal_at=1.5", "reveal=at&reveal_at=-5"]) {
      expect((await setReveal(body)).status, body).toBe(400);
    }
    expect(await env.DB.prepare("SELECT reveal_mode, reveal_at FROM events WHERE id = ?").bind(eventId).first()).toEqual({ reveal_mode: "now", reveal_at: null });
  });

  it("holds digests and recaps until the reveal, then sends them with the hidden photos", async () => {
    const token = "e5".repeat(16);
    const { eventId, annPhoto, setReveal } = await setup(token);
    await env.DB.prepare("UPDATE photos SET starred_at = ? WHERE id = ?").bind(Date.now(), annPhoto).run();
    await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, guest_id, token, created_at, last_sent_at) VALUES (?, 'bob@example.com', ?, ?, 0, 0)")
      .bind(eventId, BOB_ID, "f".repeat(32))
      .run();
    expect((await setReveal(`reveal=at&reveal_at=${Date.now() + DAY}`)).status).toBe(303);
    const sent = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const recapDue = Date.parse("2026-06-01") + 4 * DAY;

    await runDigests(env);
    await runRecaps(env, Math.max(recapDue, Date.now()));
    expect(sent).not.toHaveBeenCalled();

    await env.DB.prepare("UPDATE events SET reveal_at = ? WHERE id = ?").bind(Date.now() - 1000, eventId).run();
    await runDigests(env);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(sent.mock.calls[0]![1]!.body)).html).toContain(annPhoto);
    await runRecaps(env, Math.max(recapDue, Date.now()));
    expect(sent).toHaveBeenCalledTimes(2);
  });
});
