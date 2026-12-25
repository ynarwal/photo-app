import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageBytes, imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";

async function addEvent(token: string) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind("h@example.com", "Party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

async function upload(token: string, original: number[], guest = "Zoe") {
  const body = new FormData();
  body.append("original", new File([imageBytes("image/jpeg", original)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  return exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=${guest}; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
}

async function sha(bytes: number[]) {
  const digest = await crypto.subtle.digest("SHA-256", imageBytes("image/jpeg", bytes));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function claim(token: string, hash: string, cookie?: string) {
  return exports.default.fetch(`${ORIGIN}/e/${token}/photos/known`, {
    method: "POST",
    body: JSON.stringify({ hash }),
    headers: { cookie: cookie ?? `guest_name=Max; ${await signedGuestCookie(token, crypto.randomUUID())}`, "content-type": "application/json" },
  });
}

describe("claiming a photo the event already has", () => {
  it("records the guest as an uploader of a known hash", async () => {
    const token = "3".repeat(32);
    const eventId = await addEvent(token);
    const first = (await (await upload(token, [3, 1, 4], "Zoe")).json()) as { id: string };
    const maxId = "b1b1b1b1-0000-0000-0000-000000000001";
    const res = await claim(token, await sha([3, 1, 4]), `guest_name=Max; ${await signedGuestCookie(token, maxId)}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ known: true, id: first.id, pending: false, saveName: `party-${first.id.slice(0, 8)}.jpg` });
    const rows = await env.DB.prepare("SELECT guest_id FROM photo_uploaders WHERE photo_id = ?").bind(first.id).all();
    expect(rows.results.map((r) => r.guest_id)).toContain(maxId);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first<{ n: number }>();
    expect(count!.n).toBe(1);
  });

  it("says unknown for a hash the event does not have", async () => {
    const token = "4".repeat(32);
    await addEvent(token);
    const res = await claim(token, await sha([1, 1, 1]));
    expect(await res.json()).toEqual({ known: false });
  });

  it("does not match a hash from another event", async () => {
    await addEvent("5".repeat(32));
    await addEvent("6".repeat(32));
    await upload("5".repeat(32), [2, 7, 1, 8]);
    const res = await claim("6".repeat(32), await sha([2, 7, 1, 8]));
    expect(await res.json()).toEqual({ known: false });
  });

  it("gives a stranger without the link a 404", async () => {
    const res = await claim("7".repeat(32), await sha([3, 1, 4]));
    expect(res.status).toBe(404);
  });

  it("refuses a malformed hash", async () => {
    const token = "8".repeat(32);
    await addEvent(token);
    expect((await claim(token, "nope")).status).toBe(400);
  });
});

it("turns away a guest with no name, and every guest when only the host adds photos", async () => {
  const token = "7e".repeat(16);
  const eventId = await addEvent(token);
  await upload(token, [2, 7, 1]);
  const hash = await sha([2, 7, 1]);
  const uploaders = () => env.DB.prepare("SELECT COUNT(*) AS n FROM photo_uploaders JOIN photos ON photos.id = photo_id WHERE event_id = ?").bind(eventId).first("n");
  const before = await uploaders();
  expect((await claim(token, hash, "")).status).toBe(403);
  await env.DB.prepare("UPDATE events SET just_me = 1 WHERE id = ?").bind(eventId).run();
  expect((await claim(token, hash)).status).toBe(403);
  expect(await uploaders()).toBe(before);
});

it("counts a first-time guest under the id the event page gave them, and says when the photo is still waiting for the host", async () => {
  const token = "8e".repeat(16);
  const eventId = await addEvent(token);
  await upload(token, [1, 6, 1]);
  await env.DB.prepare("UPDATE photos SET approved = 0 WHERE event_id = ?").bind(eventId).run();
  const page = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Max" } });
  const guestId = new RegExp(`guest_id_${token}=([0-9a-f-]{36})`).exec(page.headers.get("set-cookie") ?? "")?.[1];
  expect(guestId).toBeDefined();
  const res = await claim(token, await sha([1, 6, 1]), `guest_name=Max; ${await signedGuestCookie(token, guestId!)}`);
  expect(await res.json()).toMatchObject({ known: true, pending: true });
  expect(res.headers.getSetCookie().map((cookie) => cookie.split(";")[0])).toEqual(["guest_name=Max"]);
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM event_guests WHERE event_id = ? AND guest_id = ?").bind(eventId, guestId!).first("n")).toBe(1);
  const again = await claim(token, await sha([1, 6, 1]), `guest_name=Max; ${await signedGuestCookie(token, guestId!)}`);
  expect(again.headers.getSetCookie().map((cookie) => cookie.split(";")[0])).toEqual(["guest_name=Max"]);
});
