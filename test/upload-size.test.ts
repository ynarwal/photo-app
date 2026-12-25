import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { imageBytes } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";
import { prepare } from "../src/features/event-page/client/_prepare";

const ORIGIN = "https://example.com";
const TOKEN = "d".repeat(32);

async function uploadWithSize(fields: Record<string, string>): Promise<{ width: number | null; height: number | null }> {
  await env.DB.prepare("INSERT OR IGNORE INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Party', '2026-06-01', ?, ?)")
    .bind(TOKEN, Date.now())
    .run();
  const body = new FormData();
  body.append("original", new File([imageBytes("image/jpeg", new TextEncoder().encode(crypto.randomUUID()))], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageBytes("image/jpeg", new TextEncoder().encode("t"))], "t.jpg", { type: "image/jpeg" }));
  for (const [key, value] of Object.entries(fields)) body.append(key, value);
  const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Zoe; ${await signedGuestCookie(TOKEN, crypto.randomUUID())}` } });
  expect(res.status).toBe(201);
  const { id } = (await res.json()) as { id: string };
  return (await env.DB.prepare("SELECT width, height FROM photos WHERE id = ?").bind(id).first())!;
}

it("stores a valid width and height", async () => {
  expect(await uploadWithSize({ width: "4032", height: "3024" })).toEqual({ width: 4032, height: 3024 });
  expect(await uploadWithSize({ width: "1", height: "100000" })).toEqual({ width: 1, height: 100000 });
});

it("stores null when the size is missing", async () => {
  expect(await uploadWithSize({})).toEqual({ width: null, height: null });
});

it("stores null for out-of-range or malformed values", async () => {
  expect(await uploadWithSize({ width: "0", height: "100001" })).toEqual({ width: null, height: null });
  expect(await uploadWithSize({ width: "-5", height: "12.5" })).toEqual({ width: null, height: null });
  expect(await uploadWithSize({ width: "abc", height: "" })).toEqual({ width: null, height: null });
});

it("reports the original's size even when the decode was shrunk", async () => {
  const tools = {
    createBitmap: async (_s: unknown, resize?: { resizeWidth?: number }) => ({ width: resize?.resizeWidth ?? 6000, height: 1200, close() {} }),
    readSize: async () => ({ width: 6000, height: 4000 }),
    createCanvas: () => ({ width: 0, height: 0, getContext: () => ({ fillRect() {}, drawImage() {} }), toBlob: (done: (b: Blob) => void) => done(new Blob(["x"])) }),
    decodeHeic: async () => ({}),
  };
  const prepared = await prepare(tools, new File(["x"], "a.jpg", { type: "image/jpeg" }));
  expect([prepared.width, prepared.height]).toEqual([6000, 4000]);
});
