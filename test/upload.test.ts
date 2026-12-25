import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { imageBytes, imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const TOKEN = "c".repeat(32);

async function addEvent(token = TOKEN) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind("h@example.com", "Party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

async function post(token: string, original: File, thumb: File | null, cookieOrDefault?: string | null) {
  const cookie = cookieOrDefault === undefined ? `guest_name=Zoe; ${await signedGuestCookie(token, crypto.randomUUID())}` : cookieOrDefault;
  const body = new FormData();
  body.append("original", original);
  if (thumb) body.append("thumb", thumb);
  return exports.default.fetch(`${ORIGIN}/e/${token}/photos`, {
    method: "POST",
    body,
    headers: cookie ? { cookie } : {},
  });
}

const jpeg = (size = 10) => new File([size === 0 ? new Uint8Array(0) : imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

describe("photo upload", () => {
  it("stores original and thumbnail in R2 and records the photo", async () => {
    const eventId = await addEvent();
    const response = await post(TOKEN, jpeg(), jpeg(5));
    const { id } = (await response.json()) as { id: string };

    expect(response.status).toBe(201);
    expect(await env.PHOTOS.head(`events/${eventId}/${id}/original`)).not.toBeNull();
    expect(await env.PHOTOS.head(`events/${eventId}/${id}/thumb`)).not.toBeNull();
    const row = await env.DB.prepare("SELECT event_id, guest_name, created_at FROM photos WHERE id = ?")
      .bind(id)
      .first<{ event_id: number; guest_name: string; created_at: number }>();
    expect(row).toMatchObject({ event_id: eventId, guest_name: "Zoe" });
    expect(row!.created_at).toBeGreaterThan(0);
  });

  it("leaves no objects behind when the display copy fails to store", async () => {
    const token = "7".repeat(32);
    const eventId = await addEvent(token);
    const realPut = env.PHOTOS.put.bind(env.PHOTOS);
    const spy = vi.spyOn(env.PHOTOS, "put").mockImplementation(((key: string, ...rest: unknown[]) => {
      if (key.endsWith("/display")) return Promise.reject(new Error("boom"));
      return (realPut as (...args: unknown[]) => Promise<unknown>)(key, ...rest);
    }) as typeof env.PHOTOS.put);
    const body = new FormData();
    body.append("original", jpeg());
    body.append("thumb", jpeg(5));
    body.append("display", jpeg(3));
    let status = 0;
    try {
      const response = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Zoe; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
      status = response.status;
    } catch {
      status = 500;
    } finally {
      spy.mockRestore();
    }
    expect(status).toBeGreaterThanOrEqual(500);
    expect((await env.PHOTOS.list({ prefix: `events/${eventId}/` })).objects).toEqual([]);
    const rows = await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first<{ n: number }>();
    expect(rows!.n).toBe(0);
  });

  it("stores a screen-sized copy and serves it, falling back to the original for older photos", async () => {
    const token = "9".repeat(32);
    const eventId = await addEvent(token);
    const body = new FormData();
    body.append("original", new File([imageBytes("image/jpeg", [1, 2, 3])], "a.jpg", { type: "image/jpeg" }));
    body.append("thumb", jpeg(5));
    body.append("display", new File([imageBytes("image/jpeg", [9, 9])], "d.jpg", { type: "image/jpeg" }));
    const created = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Zoe; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
    const { id } = (await created.json()) as { id: string };
    expect(await env.PHOTOS.head(`events/${eventId}/${id}/display`)).not.toBeNull();
    const shown = await exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/display`);
    expect(new Uint8Array(await shown.arrayBuffer())).toEqual(imageBytes("image/jpeg", [9, 9]));

    await env.PHOTOS.delete(`events/${eventId}/${id}/display`);
    const fallback = await exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/display`);
    expect(fallback.status).toBe(200);
    expect(new Uint8Array(await fallback.arrayBuffer())).toEqual(imageBytes("image/jpeg", [1, 2, 3]));
  });

  it("sends each copy as what it is: the smaller ones as JPEG, and the original standing in for one as itself", async () => {
    const token = crypto.randomUUID().replaceAll("-", "");
    const eventId = await addEvent(token);
    const body = new FormData();
    body.append("original", new File([imageBytes("image/png", [1, 2, 3])], "a.png", { type: "image/png" }));
    body.append("thumb", jpeg(5));
    body.append("display", jpeg(6));
    const { id } = (await (await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Zoe; ${await signedGuestCookie(token, crypto.randomUUID())}` } })).json()) as { id: string };
    const typeOf = async (kind: string) => {
      const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/${kind}`);
      await res.arrayBuffer();
      return res.headers.get("content-type");
    };
    expect([await typeOf("thumb"), await typeOf("display"), await typeOf("original")]).toEqual(["image/jpeg", "image/jpeg", "image/png"]);
    await env.PHOTOS.delete(`events/${eventId}/${id}/display`);
    expect(await typeOf("display")).toBe("image/png");
  });

  it("rejects a screen-sized copy that is not a JPEG", async () => {
    const token = "8".repeat(32);
    await addEvent(token);
    const body = new FormData();
    body.append("original", jpeg());
    body.append("thumb", jpeg(5));
    body.append("display", new File(["x"], "d.txt", { type: "text/plain" }));
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Zoe; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
    expect(res.status).toBe(415);
  });

  it("rejects an unknown event token", async () => {
    const response = await post("d".repeat(32), jpeg(), jpeg());
    expect(response.status).toBe(404);
  });

  it("rejects non-images", async () => {
    await addEvent("e".repeat(32));
    const file = new File(["hi"], "a.txt", { type: "text/plain" });
    expect((await post("e".repeat(32), file, jpeg())).status).toBe(415);
    const svg = new File(["<svg/>"], "a.svg", { type: "image/svg+xml" });
    expect((await post("e".repeat(32), svg, jpeg())).status).toBe(415);
  });

  it("refuses a huge content-length with 413 before reading the body", async () => {
    await addEvent("a".repeat(32));
    const res = await exports.default.fetch(`${ORIGIN}/e/${"a".repeat(32)}/photos`, {
      method: "POST",
      body: "x",
      headers: { cookie: `guest_name=Zoe; ${await signedGuestCookie("a".repeat(32), crypto.randomUUID())}`, "content-type": "multipart/form-data; boundary=zzz", "content-length": String(60 * 1024 * 1024) },
    });
    expect(res.status).toBe(413);
    expect(await res.text()).toContain("Photos must be under 25 MB.");
  });

  it("rejects files over 25 MB", async () => {
    await addEvent("f".repeat(32));
    const big = new File([imageOfSize("image/jpeg", 25 * 1024 * 1024 + 1)], "big.jpg", { type: "image/jpeg" });
    expect((await post("f".repeat(32), big, jpeg())).status).toBe(413);
  });

  it("requires a thumbnail and a guest name", async () => {
    await addEvent("1".repeat(32));
    expect((await post("1".repeat(32), jpeg(), null)).status).toBe(400);
    expect((await post("1".repeat(32), jpeg(), jpeg(), null)).status).toBe(403);
  });

  it("shows a multiple-image upload input on the event page", async () => {
    await addEvent("2".repeat(32));
    const page = await exports.default.fetch(`${ORIGIN}/e/${"2".repeat(32)}`, { headers: { cookie: "guest_name=Zoe" } });
    expect(await page.text()).toContain('accept="image/*,video/*" multiple');
  });
});

describe("the smaller copies sent with a photo", () => {
  const TOO_BIG_THUMB = 2 * 1024 * 1024 + 1;
  const TOO_BIG_DISPLAY = 5 * 1024 * 1024 + 1;

  it.each([
    ["an empty thumbnail", 0, 5, "Thumbnail is too large."],
    ["a thumbnail over 2 MB", TOO_BIG_THUMB, 5, "Thumbnail is too large."],
    ["an empty screen-sized copy", 5, 0, "Screen-sized copy is too large."],
    ["a screen-sized copy over 5 MB", 5, TOO_BIG_DISPLAY, "Screen-sized copy is too large."],
  ])("refuses %s and keeps nothing", async (_, thumbBytes, displayBytes, message) => {
    const token = crypto.randomUUID().replaceAll("-", "");
    const eventId = await addEvent(token);
    const body = new FormData();
    body.append("original", jpeg());
    body.append("thumb", jpeg(thumbBytes));
    body.append("display", jpeg(displayBytes));
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Zoe; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
    expect(res.status).toBe(413);
    expect(await res.text()).toBe(message);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first("n")).toBe(0);
    expect((await env.PHOTOS.list({ prefix: `events/${eventId}/` })).objects).toEqual([]);
  });
});
