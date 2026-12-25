import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeAll, expect, it, vi } from "vitest";
import worker from "../src/index";
import { signedGuestCookie } from "./guest-cookie";
import { imageBytes, imageOfSize } from "./fake-images";
import { Waits, heldEnv } from "./waits";

const ORIGIN = SITE_ORIGIN;
const OPEN = "a1".repeat(16);
const LOCKED = "b2".repeat(16);
const INVITED = "c3".repeat(16);
const INVITE = "d4".repeat(16);
const PHOTO = "aaaaaaaa-0000-0000-0000-000000000001";
const OLDER_PHOTO = "aaaaaaaa-0000-0000-0000-000000000002";
const WAITING_PHOTO = "aaaaaaaa-0000-0000-0000-000000000003";
const OTHER_WAITING_PHOTO = "aaaaaaaa-0000-0000-0000-000000000008";
const REPORTED_PHOTO = "aaaaaaaa-0000-0000-0000-000000000004";
const DOOMED_PHOTO = "aaaaaaaa-0000-0000-0000-000000000005";
const SELECTED = Array.from({ length: 10 }, (_, i) => `cccccccc-0000-0000-0000-00000000000${i}`);
const RUDE = Array.from({ length: 10 }, (_, i) => `dddddddd-0000-0000-0000-00000000000${i}`);
const SENT_PHOTO = "aaaaaaaa-0000-0000-0000-000000000007";
const LOCKED_PHOTO = "aaaaaaaa-0000-0000-0000-000000000009";
const VOICE = "bbbbbbbb-0000-0000-0000-000000000001";
const NOTE = "bbbbbbbb-0000-0000-0000-000000000002";
const GUEST_ID = "33333333-3333-3333-3333-333333333333";
const GUEST = `guest_name=Zoe; ${await signedGuestCookie(OPEN, GUEST_ID)}`;
const OTHER_GUEST = `guest_name=Bob; ${await signedGuestCookie(OPEN, "44444444-4444-4444-4444-444444444444")}`;
const HOST_EMAIL = "host@example.com";
const HOST = "session=host-session";
const HOST_AS_GUEST = `${HOST}; ${GUEST}`;
const PASSWORD = "open-sesame";

const DIRECT_UPLOADS = { FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://photos.example.com/bucket", R2_ACCESS_KEY_ID: "key", R2_SECRET_ACCESS_KEY: "secret" };

type Action = { name: string; method?: string; path: string; cookie?: string; form?: Record<string, string | File>; json?: unknown; body?: Uint8Array; headers?: Record<string, string>; status: number; wholePage?: number; waits: number };

async function hash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function addEvent(token: string): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, 'Party', '2026-06-01', ?, ?, 'guests_100') RETURNING id")
    .bind(HOST_EMAIL, token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

async function addPhoto(eventId: number, id: string, minutesAgo: number, approved = 1, name = "Zoe"): Promise<void> {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, approved) VALUES (?, ?, ?, ?, 'image/jpeg', ?, ?)")
    .bind(id, eventId, name, GUEST_ID, Date.now() - minutesAgo * 60_000, approved)
    .run();
  for (const file of ["original", "thumb", "display"]) await env.PHOTOS.put(`events/${eventId}/${id}/${file}`, `${file}-bytes`);
}

function requestFor(action: Action): Request {
  const headers = new Headers(action.headers);
  if (action.cookie) headers.set("cookie", action.cookie);
  let body: BodyInit | null = action.body ?? null;
  if (action.form) {
    body = new FormData();
    for (const [name, value] of Object.entries(action.form)) body.append(name, value);
  }
  if (action.json !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(action.json);
  }
  return new Request(`${ORIGIN}${action.path}`, { method: action.method ?? "GET", headers, body, redirect: "manual" });
}

// A streamed page starts arriving before its photos are read, so wholePage counts the waits until all of it has arrived.
async function answer(action: Action, waits: Waits): Promise<Response> {
  vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : input);
    return waits.hold(`fetch ${url.hostname}`, async () => Response.json({ id: "x", url: "https://checkout.stripe.com/pay" }));
  });
  const ctx = createExecutionContext();
  const response = await worker.fetch(requestFor(action) as Parameters<typeof worker.fetch>[0], { ...heldEnv(env, waits), ...DIRECT_UPLOADS } as Env, ctx);
  const roundsBeforeReply = waits.rounds.length;
  const reply = await response.text();
  if (action.wholePage !== undefined) expect(waits.rounds.length, `whole page: ${action.name}`).toBe(action.wholePage);
  await waitOnExecutionContext(ctx);
  waits.rounds.length = roundsBeforeReply;
  if (response.status !== action.status) throw new Error(`"${action.name}" got ${response.status}: ${reply.slice(0, 120)}`);
  return response;
}

let actions: Action[] = [];

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash("host-session"), HOST_EMAIL, Date.now() + 3600_000).run();
  const id = await addEvent(OPEN);
  await env.DB.prepare("UPDATE events SET faces_enabled = 1 WHERE id = ?").bind(id).run();
  const lockedId = await addEvent(LOCKED);
  await addPhoto(lockedId, LOCKED_PHOTO, 1);
  const invitedId = await addEvent(INVITED);
  const doomedId = await addEvent("f6".repeat(16));
  for (const [i, photo] of [PHOTO, OLDER_PHOTO, REPORTED_PHOTO, DOOMED_PHOTO].entries()) await addPhoto(id, photo, i);
  for (const photo of [WAITING_PHOTO, OTHER_WAITING_PHOTO]) await addPhoto(id, photo, 1, 0);
  for (const photo of SELECTED) await addPhoto(id, photo, 60);
  for (const photo of RUDE) await addPhoto(id, photo, 60, 1, "Rude");
  await env.DB.prepare("INSERT INTO photo_reports (photo_id, guest_id, created_at) VALUES (?, ?, ?)").bind(REPORTED_PHOTO, GUEST_ID, Date.now()).run();
  await env.DB.prepare("UPDATE events SET invite_only = 1 WHERE id = ?").bind(invitedId).run();
  await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, 'ann@example.com', ?, ?)").bind(invitedId, INVITE, Date.now()).run();
  await env.DB.prepare("INSERT INTO guestbook (id, event_id, guest_name, audio_type, duration_s, created_at) VALUES (?, ?, 'Zoe', 'audio/webm', 5, ?)").bind(VOICE, id, Date.now()).run();
  await env.PHOTOS.put(`events/${id}/guestbook/${VOICE}`, "voice-bytes");
  const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, 'Cake', ?) RETURNING id").bind(id, Date.now()).first<{ id: number }>();
  const comment = await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (?, 'Zoe', 'hello', ?) RETURNING id").bind(PHOTO, Date.now()).first<{ id: number }>();
  await env.DB.prepare("INSERT INTO pending_uploads (id, event_id, guest_id, content_type, created_at) VALUES (?, ?, ?, 'image/jpeg', ?)").bind(SENT_PHOTO, id, GUEST_ID, Date.now()).run();
  for (const file of ["original", "thumb", "display"]) await env.PHOTOS.put(`events/${id}/${SENT_PHOTO}/${file}`, imageBytes("image/jpeg", new TextEncoder().encode(`sent-${file}`)));
  const protect: Action = { name: "protect", method: "POST", path: `/host/events/${lockedId}/password`, cookie: HOST, form: { protect: "1", password: PASSWORD }, status: 303, waits: 0 };
  await answer(protect, new Waits());
  const entered = await answer({ name: "enter", method: "POST", path: `/e/${LOCKED}/password`, form: { password: PASSWORD }, status: 303, waits: 0 }, new Waits());
  const unlocked = entered.headers.get("set-cookie")!.split(";")[0]!;
  const e = `/e/${OPEN}`;
  const p = `${e}/photos/${PHOTO}`;
  const h = `/host/events/${id}`;
  const image = (name: string, size: number) => new File([imageOfSize("image/jpeg", size)], name, { type: "image/jpeg" });
  const page = { "sec-fetch-dest": "document", accept: "text/html" };
  actions = [
    { name: "guest opens the event", path: e, headers: page, status: 200, wholePage: 2, waits: 1 },
    { name: "guest saves a name", method: "POST", path: `${e}/name`, form: { name: "Zoe" }, status: 303, waits: 1 },
    { name: "guest opens the event again", path: e, cookie: GUEST, headers: page, status: 200, wholePage: 1, waits: 1 },
    { name: "guest scrolls or sorts the grid", path: `${e}?fragment=1&sort=liked`, cookie: GUEST, status: 200, waits: 1 },
    { name: "guest loads a thumbnail", path: `${p}/thumb`, cookie: GUEST, status: 200, waits: 1 },
    { name: "guest opens a photo", path: `${p}/display`, cookie: GUEST, status: 200, waits: 1 },
    { name: "guest sends a photo", method: "POST", path: `${e}/photos`, cookie: GUEST, form: { original: image("a.jpg", 10), thumb: image("t.jpg", 5) }, status: 201, waits: 4 },
    { name: "guest starts sending a photo", method: "POST", path: `${e}/photos/direct`, cookie: GUEST, form: { type: "image/jpeg", original_bytes: "10", thumb_bytes: "5", display_bytes: "7" }, status: 201, waits: 2 },
    { name: "guest finishes sending a photo", method: "POST", path: `${e}/photos/direct/${SENT_PHOTO}`, cookie: GUEST, status: 201, waits: 4 },
    { name: "guest checks for known photos", method: "POST", path: `${e}/photos/known`, cookie: GUEST, json: { hash: "0".repeat(64) }, status: 200, waits: 2 },
    { name: "guest reads likes", path: `${p}/like`, cookie: GUEST, status: 200, waits: 2 },
    { name: "guest likes a photo", method: "POST", path: `${p}/like`, cookie: GUEST, status: 200, waits: 2 },
    { name: "guest takes a like back", method: "DELETE", path: `${p}/like`, cookie: GUEST, status: 200, waits: 2 },
    { name: "guest reads comments", path: `${p}/comments`, cookie: GUEST, status: 200, waits: 2 },
    { name: "guest comments", method: "POST", path: `${p}/comments`, cookie: GUEST, json: { body: "Lovely" }, status: 201, waits: 2 },
    { name: "host deletes a comment", method: "POST", path: `${p}/comments/${comment!.id}/delete`, cookie: HOST_AS_GUEST, status: 204, waits: 2 },
    { name: "host makes an album", method: "POST", path: `${e}/albums`, cookie: HOST_AS_GUEST, json: { name: "Dance" }, status: 201, waits: 2 },
    { name: "host renames an album", method: "POST", path: `${e}/albums/${album!.id}/rename`, cookie: HOST_AS_GUEST, json: { name: "Cakes" }, status: 200, waits: 2 },
    { name: "host puts a photo in an album", method: "POST", path: `${p}/album`, cookie: HOST_AS_GUEST, json: { album: album!.id }, status: 200, waits: 2 },
    { name: "guest opens albums", path: `${e}/albums`, cookie: GUEST, status: 200, waits: 1 },
    { name: "guest reports a photo", method: "POST", path: `${p}/report`, cookie: OTHER_GUEST, status: 204, waits: 2 },
    { name: "guest deletes a photo", method: "POST", path: `${e}/photos/${DOOMED_PHOTO}/delete`, cookie: GUEST, status: 204, waits: 2 },
    { name: "guest opens the guestbook", path: `${e}/guestbook`, cookie: GUEST, status: 200, waits: 1 },
    { name: "guest writes in the guestbook", method: "POST", path: `${e}/guestbook`, cookie: GUEST, json: { body: "Congratulations", id: NOTE }, status: 201, waits: 2 },
    { name: "guest records a voice note", method: "POST", path: `${e}/guestbook/voice?duration=3`, cookie: GUEST, body: new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]), headers: { "content-type": "audio/webm" }, status: 201, waits: 4 },
    { name: "guest plays a voice note", path: `${e}/guestbook/${VOICE}/audio`, cookie: GUEST, status: 200, waits: 2 },
    { name: "guest opens the slideshow", path: `${e}/slideshow`, cookie: GUEST, headers: page, status: 200, waits: 1 },
    { name: "slideshow checks for photos", path: `${e}/slideshow/photos`, cookie: GUEST, status: 200, waits: 1 },
    { name: "guest downloads the zip", path: `${e}/photos.zip`, cookie: GUEST, status: 200, waits: 2 },
    { name: "guest asks for a zip link", method: "POST", path: `${e}/zip-link`, cookie: GUEST, form: { ids: PHOTO }, status: 200, waits: 2 },
    { name: "guest opts in to faces", method: "POST", path: `${e}/faces`, cookie: GUEST, json: { optin: true }, status: 204, waits: 2 },
    { name: "guest signs up for the digest", method: "POST", path: `${e}/digest`, cookie: GUEST, json: { email: "zoe@example.com" }, status: 204, waits: 2 },
    { name: "guest meets the password page", path: `/e/${LOCKED}`, headers: page, status: 401, waits: 1 },
    { name: "guest enters the password", method: "POST", path: `/e/${LOCKED}/password`, form: { password: PASSWORD }, status: 303, waits: 2 },
    { name: "guest with the password loads a thumbnail", path: `/e/${LOCKED}/photos/${LOCKED_PHOTO}/thumb`, cookie: `guest_name=Zoe; ${unlocked}`, status: 200, waits: 1 },
    { name: "guest with the password opens the event", path: `/e/${LOCKED}`, headers: page, cookie: `guest_name=Zoe; ${unlocked}`, status: 200, wholePage: 2, waits: 1 },
    { name: "guest meets the invite-only page", path: `/e/${INVITED}`, headers: page, status: 200, waits: 1 },
    { name: "guest follows an invite", path: `/i/${INVITE}`, headers: page, status: 303, waits: 2 },
    { name: "invited guest opens the event", path: `/e/${INVITED}`, headers: page, cookie: `guest_name=Ann; invite=${INVITE}`, status: 200, wholePage: 2, waits: 1 },
    { name: "visitor opens the landing page", path: "/", status: 200, waits: 0 },
    { name: "visitor opens pricing", path: "/pricing", status: 200, waits: 0 },
    { name: "visitor opens the sample event", path: "/demo", status: 200, waits: 0 },
    { name: "visitor opens the terms", path: "/terms", status: 200, waits: 0 },
    { name: "host opens sign-in", path: "/login", status: 200, waits: 0 },
    { name: "host asks for a sign-in email", method: "POST", path: "/login", form: { email: "new-host@example.com" }, status: 200, waits: 3 },
    { name: "host opens the landing page", path: "/", cookie: HOST, status: 200, waits: 1 },
    { name: "host opens the home page", path: "/host", cookie: HOST, status: 200, waits: 1 },
    { name: "host opens the new event form", path: "/host/new", cookie: HOST, status: 200, waits: 1 },
    { name: "host creates an event", method: "POST", path: "/host", cookie: HOST, form: { name: "New", date: "2026-07-01" }, status: 303, waits: 2 },
    { name: "host turns guest faces on", method: "POST", path: `${h}/faces`, cookie: HOST, form: { faces: "1" }, status: 303, waits: 2 },
    { name: "host opens Share", path: h, cookie: HOST, status: 200, waits: 2 },
    { name: "host opens Guest page", path: `${h}/guest-page`, cookie: HOST, status: 200, waits: 2 },
    { name: "host opens Settings", path: `${h}/settings`, cookie: HOST, status: 200, waits: 2 },
    { name: "host opens Stats", path: `${h}/stats`, cookie: HOST, status: 200, waits: 2 },
    { name: "host opens the guest page", path: e, cookie: HOST_AS_GUEST, headers: page, status: 200, wholePage: 2, waits: 1 },
    { name: "host opens print cards", path: `${h}/cards`, cookie: HOST, status: 200, waits: 1 },
    { name: "host opens the upgrade page", path: `${h}/upgrade`, cookie: HOST, status: 200, waits: 2 },
    { name: "host picks a cover photo", path: `${h}/cover-photos`, cookie: HOST, status: 200, waits: 2 },
    { name: "host saves details", method: "POST", path: `${h}/details`, cookie: HOST, form: { name: "Party", date: "2026-06-01" }, status: 303, waits: 2 },
    { name: "host saves the welcome note", method: "POST", path: `${h}/welcome`, cookie: HOST, form: { note: "Hi", signature: "Us" }, status: 303, waits: 2 },
    { name: "host turns comments on", method: "POST", path: `${h}/comments`, cookie: HOST, form: { comments: "1" }, status: 303, waits: 2 },
    { name: "host turns approval on", method: "POST", path: `${h}/approval`, cookie: HOST, form: { approval: "1" }, status: 303, waits: 2 },
    { name: "host approves a photo", method: "POST", path: `${h}/review/${WAITING_PHOTO}/approve`, cookie: HOST, status: 303, waits: 2 },
    { name: "host deletes a waiting photo", method: "POST", path: `${h}/review/${OTHER_WAITING_PHOTO}/delete`, cookie: HOST, status: 303, waits: 3 },
    { name: "host deletes a reported photo", method: "POST", path: `${h}/reports/${REPORTED_PHOTO}/delete`, cookie: HOST, status: 303, waits: 2 },
    { name: "host sets the reveal", method: "POST", path: `${h}/reveal`, cookie: HOST, form: { reveal: "now" }, status: 303, waits: 2 },
    { name: "host adds a challenge", method: "POST", path: `${h}/challenges`, cookie: HOST, form: { name: "The cake" }, status: 303, waits: 3 },
    { name: "host sets a password", method: "POST", path: `/host/events/${lockedId}/password`, cookie: HOST, form: { protect: "1", password: PASSWORD }, status: 303, waits: 2 },
    { name: "host invites a guest", method: "POST", path: `/host/events/${invitedId}/invites`, cookie: HOST, form: { email: "bob@example.com" }, status: 303, waits: 3 },
    { name: "host stars a photo", method: "POST", path: `${p}/star`, cookie: HOST_AS_GUEST, status: 200, waits: 2 },
    { name: "host sets the cover", method: "POST", path: `${p}/cover`, cookie: HOST_AS_GUEST, status: 204, waits: 2 },
    { name: "host deletes ten photos", method: "POST", path: `${e}/photos/delete`, cookie: HOST_AS_GUEST, json: { ids: SELECTED }, status: 200, waits: 7 },
    { name: "host deletes a guest's ten photos", method: "POST", path: `${e}/photos/delete-by`, cookie: HOST_AS_GUEST, json: { name: "Rude" }, status: 200, waits: 8 },
    { name: "host starts checkout", method: "POST", path: `${h}/upgrade`, cookie: HOST, form: { tier: "guests_250" }, status: 303, waits: 2 },
    { name: "host opens prepaid events", path: "/host/packs", cookie: HOST, status: 200, waits: 1 },
    { name: "host resets the link", method: "POST", path: `/host/events/${doomedId}/revoke`, cookie: HOST, status: 303, waits: 2 },
    { name: "host deletes an event", method: "POST", path: `/host/events/${doomedId}/delete`, cookie: HOST, form: { confirm_name: "party" }, status: 303, waits: 3 },
    { name: "host signs out", method: "POST", path: "/logout", cookie: HOST, status: 302, waits: 1 },
  ];
});

it("answers each action after a fixed number of waits on the database, storage or another site", async () => {
  const measured: Record<string, number> = {};
  for (const action of actions) {
    const waits = new Waits();
    await answer(action, waits);
    measured[action.name] = waits.rounds.length;
  }
  expect(measured).toEqual(Object.fromEntries(actions.map(({ name, waits }) => [name, waits])));
}, 60_000);
