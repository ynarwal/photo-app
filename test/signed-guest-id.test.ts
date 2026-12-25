import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { imageBytes } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const ANN_ID = "aaaaaaaa-1111-4111-8111-111111111111";
const RELOAD = "Reload the page to send your photos.";

let token = "";
let eventId = 0;

beforeEach(async () => {
  token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('signed@example.com', 'Party', '2026-06-01', ?, ?) RETURNING id")
    .bind(token, Date.now())
    .first<{ id: number }>();
  eventId = row!.id;
});

async function call(method: string, path: string, cookie: string, body: BodyInit | null = null) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}/e/${token}${path}`, { method, headers: { cookie, "sec-fetch-dest": "document" }, body, redirect: "manual" }), env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

function photo(bytes: number[]) {
  const form = new FormData();
  form.append("original", new File([imageBytes("image/png", bytes)], "a.png", { type: "image/png" }));
  form.append("thumb", new File([imageBytes("image/jpeg", [9])], "t.jpg", { type: "image/jpeg" }));
  return form;
}

function guestIdFrom(response: Response): string | null {
  const set = response.headers.getSetCookie().find((cookie) => cookie.startsWith(`guest_id_${token}=`));
  return set?.split(";")[0] ?? null;
}

const countPhotos = () => env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first<number>("n");
const countGuests = () => env.DB.prepare("SELECT COUNT(*) AS n FROM event_guests WHERE event_id = ?").bind(eventId).first<number>("n");
const photoGuestIds = async () => (await env.DB.prepare("SELECT DISTINCT guest_id FROM photos WHERE event_id = ?").bind(eventId).all<{ guest_id: string }>()).results.map((row) => row.guest_id);

describe("a guest id the server didn't sign", () => {
  it("is refused when made up, and counts no guest", async () => {
    const refused = await call("POST", "/photos", `guest_name=Script; guest_id_${token}=${crypto.randomUUID()}`, photo([1]));
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe(RELOAD);
    expect(await countPhotos()).toBe(0);
    expect(await countGuests()).toBe(0);
  });

  it("is refused when a signed id or its signature is edited", async () => {
    const [name, value] = (await signedGuestCookie(token, ANN_ID)).split("=") as [string, string];
    const [id, signature] = value.split(".") as [string, string];
    const otherId = `b${id.slice(1)}`;
    const otherSignature = `${signature.startsWith("0") ? "1" : "0"}${signature.slice(1)}`;
    for (const edited of [`${otherId}.${signature}`, `${id}.${otherSignature}`, `${id}.`, `${id}.zz`]) {
      const refused = await call("POST", "/photos", `guest_name=Script; ${name}=${edited}`, photo([1]));
      expect(refused.status).toBe(403);
      expect(await refused.text()).toBe(RELOAD);
    }
    expect(await countPhotos()).toBe(0);
    expect(await countGuests()).toBe(0);
  });

  it("is refused when it was signed for another event's link", async () => {
    const otherToken = "c".repeat(32);
    const [, value] = (await signedGuestCookie(otherToken, ANN_ID)).split("=") as [string, string];
    const refused = await call("POST", "/photos", `guest_name=Script; guest_id_${token}=${value}`, photo([1]));
    expect(refused.status).toBe(403);
    expect(await countGuests()).toBe(0);
  });

  it("can't send a guestbook note", async () => {
    const refused = await call("POST", "/guestbook", `guest_name=Script; guest_id_${token}=${crypto.randomUUID()}`, JSON.stringify({ body: "Hi" }));
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe("Reload the page to send your note.");
    expect(await countGuests()).toBe(0);
  });
});

describe("a guest id the server gave out", () => {
  it("uploads and counts as one guest", async () => {
    const page = await call("GET", "", "guest_name=Ann");
    const cookie = guestIdFrom(page);
    expect(cookie).toMatch(new RegExp(`^guest_id_${token}=[0-9a-f-]{36}\\.[0-9a-f]{64}$`));
    expect((await call("POST", "/photos", `guest_name=Ann; ${cookie}`, photo([1]))).status).toBe(201);
    expect((await call("POST", "/photos", `guest_name=Ann; ${cookie}`, photo([2]))).status).toBe(201);
    expect((await call("POST", "/guestbook", `guest_name=Ann; ${cookie}`, JSON.stringify({ body: "Hi" }))).status).toBe(201);
    expect(await countGuests()).toBe(1);
  });

  it("isn't given again when the guest opens the page with it", async () => {
    const cookie = await signedGuestCookie(token, ANN_ID);
    expect(guestIdFrom(await call("GET", "", `guest_name=Ann; ${cookie}`))).toBeNull();
  });
});

describe("a guest with an unsigned id from before ids were signed", () => {
  it("gets it signed on opening the event, and stays the same guest", async () => {
    const old = `guest_id_${token}=${ANN_ID}`;
    expect((await call("POST", "/photos", `guest_name=Ann; ${old}`, photo([1]))).status).toBe(403);
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at) VALUES (?, ?, 'Ann', ?, 'image/png', ?)").bind(crypto.randomUUID(), eventId, ANN_ID, Date.now()).run();
    await env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(eventId, ANN_ID, Date.now()).run();

    const cookie = guestIdFrom(await call("GET", "", `guest_name=Ann; ${old}`));
    expect(cookie).toBe(await signedGuestCookie(token, ANN_ID));
    expect((await call("POST", "/photos", `guest_name=Ann; ${cookie}`, photo([2]))).status).toBe(201);
    expect(await photoGuestIds()).toEqual([ANN_ID]);
    expect(await countGuests()).toBe(1);
  });
});
