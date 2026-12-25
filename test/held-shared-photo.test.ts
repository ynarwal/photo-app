import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/index";
import { signedGuestCookie } from "./guest-cookie";
import { imageOfSize } from "./fake-images";

const ORIGIN = "https://example.com";
const HOST_EMAIL = "held-shared@example.com";
const FREE_GUESTS = 10;

beforeEach(() => void vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}")));
afterEach(() => vi.restoreAllMocks());

const toHex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (data: BufferSource) => toHex(await crypto.subtle.digest("SHA-256", data));

let size = 100;
const newFile = () => imageOfSize("image/jpeg", ++size, size % 251);

async function call(path: string, init: RequestInit, workerEnv: Env = env): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await app.fetch(new Request(`${ORIGIN}${path}`, init), workerEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function send(token: string, cookie: string, bytes: Uint8Array<ArrayBuffer>, workerEnv: Env = env): Promise<string> {
  const body = new FormData();
  body.append("original", new File([bytes], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  const response = await call(`/e/${token}/photos`, { method: "POST", body, headers: { cookie } }, workerEnv);
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

async function claim(token: string, cookie: string, bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const body = JSON.stringify({ hash: await sha256(bytes) });
  const response = await call(`/e/${token}/photos/known`, { method: "POST", body, headers: { cookie, "content-type": "application/json" } });
  const found = (await response.json()) as { known: boolean; id: string };
  expect(found.known).toBe(true);
  return found.id;
}

async function guest(token: string, name: string): Promise<string> {
  return `guest_name=${name}; ${await signedGuestCookie(token, crypto.randomUUID())}`;
}

async function eventWithGuests(guestCount: number) {
  const token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, 'Party', '2026-08-01', ?, ?, 'free') RETURNING id")
    .bind(HOST_EMAIL, token, Date.now())
    .first<{ id: number }>();
  const guests = await Promise.all(Array.from({ length: guestCount }, (_, i) => guest(token, `G${i + 1}`)));
  for (const cookie of guests) await send(token, cookie, newFile());
  return { eventId: row!.id, token, guests };
}

async function signInHost(): Promise<string> {
  const session = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await sha256(new TextEncoder().encode(session)), HOST_EMAIL, Date.now() + 3600_000).run();
  return `session=${session}`;
}

async function pay(eventId: number, plan: string): Promise<void> {
  const body = JSON.stringify({
    type: "checkout.session.completed",
    data: { object: { id: `cs_${crypto.randomUUID()}`, amount_total: 249, payment_status: "paid", metadata: { event_id: String(eventId), plan } } },
  });
  const timestamp = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("whsec_test_stub"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = toHex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`)));
  expect((await call("/stripe/webhook", { method: "POST", headers: { "stripe-signature": `t=${timestamp},v1=${signature}` }, body })).status).toBe(204);
  expect(await env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(eventId).first("plan")).toBe(plan);
}

async function sees(token: string, cookie: string, id: string): Promise<boolean> {
  return (await (await call(`/e/${token}`, { headers: { cookie } })).text()).includes(`/photos/${id}/thumb`);
}

describe.each([
  { route: "sent again", again: send },
  { route: "recognised before it is sent", again: claim },
])("a photo held because its first guest was past the limit, $route", ({ again }) => {
  it("is shown to everyone once a guest inside the limit adds it", async () => {
    const { token, guests } = await eventWithGuests(FREE_GUESTS);
    const file = newFile();
    const id = await send(token, await guest(token, "Eleventh"), file);
    expect(await sees(token, guests[1]!, id)).toBe(false);
    expect(await again(token, guests[0]!, file)).toBe(id);
    expect(await sees(token, guests[1]!, id)).toBe(true);
  });

  it("stays hidden when the AI check flagged it, whoever adds it next", async () => {
    const { token, guests } = await eventWithGuests(FREE_GUESTS);
    const file = newFile();
    const id = await send(token, await guest(token, "Eleventh"), file);
    await env.DB.prepare("UPDATE photos SET approved = 0, flag = 'nudity' WHERE id = ?").bind(id).run();
    expect(await again(token, guests[0]!, file)).toBe(id);
    expect(await sees(token, guests[1]!, id)).toBe(false);
  });

  it("is shown to everyone once the host adds it", async () => {
    const { token, guests } = await eventWithGuests(FREE_GUESTS);
    const file = newFile();
    const id = await send(token, await guest(token, "Eleventh"), file);
    expect(await again(token, await signInHost(), file)).toBe(id);
    expect(await sees(token, guests[1]!, id)).toBe(true);
  });

  it("stays held when another guest past the limit adds it", async () => {
    const { token, guests } = await eventWithGuests(FREE_GUESTS);
    const file = newFile();
    const [eleventh, twelfth] = [await guest(token, "Eleventh"), await guest(token, "Twelfth")];
    const id = await send(token, eleventh, file);
    await again(token, twelfth, file);
    await again(token, eleventh, file);
    expect(await sees(token, guests[1]!, id)).toBe(false);
    expect(await sees(token, twelfth, id)).toBe(true);
  });
});

describe("paying for an event", () => {
  it("shows a photo when any guest who added it fits the new tier, and keeps the rest held", async () => {
    const { eventId, token, guests } = await eventWithGuests(25);
    const [shared, own] = [newFile(), newFile()];
    const twentySixth = await guest(token, "TwentySixth");
    const sharedId = await send(token, twentySixth, shared);
    const ownId = await send(token, twentySixth, own);
    await send(token, guests[24]!, shared);
    expect(await sees(token, guests[1]!, sharedId)).toBe(false);
    await pay(eventId, "guests_25");
    expect(await sees(token, guests[1]!, sharedId)).toBe(true);
    expect(await sees(token, guests[1]!, ownId)).toBe(false);
  });

  it("shows a photo whose files were still being stored when the payment came in", async () => {
    const { eventId, token, guests } = await eventWithGuests(FREE_GUESTS);
    let paid: Promise<void> | undefined;
    const slowBucket = new Proxy(env.PHOTOS, {
      get(target, key) {
        if (key !== "put") return Reflect.get(target, key).bind(target);
        return async (...args: Parameters<R2Bucket["put"]>) => {
          paid ??= pay(eventId, "guests_25");
          await paid;
          return target.put(...args);
        };
      },
    });
    const slowEnv: Env = Object.create(env, { PHOTOS: { value: slowBucket } });
    const id = await send(token, await guest(token, "Eleventh"), newFile(), slowEnv);
    expect(await sees(token, guests[0]!, id)).toBe(true);
  });
});
