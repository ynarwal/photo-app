import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { imageBytes } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const ANN_ID = "aaaaaaaa-1111-1111-1111-111111111111";
const DIRECT_ON: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://account.r2.example/bucket", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };
const RELOAD = "Reload the page to send your photos.";

let token = "";
let eventId = 0;

beforeEach(async () => {
  token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('ids@example.com', 'Party', '2026-06-01', ?, ?) RETURNING id")
    .bind(token, Date.now())
    .first<{ id: number }>();
  eventId = row!.id;
});

async function call(path: string, cookie: string, body: BodyInit | null, withEnv = env) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}/e/${token}${path}`, { method: "POST", headers: { cookie }, body, redirect: "manual" }), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

function photo(bytes: number[]) {
  const form = new FormData();
  form.append("original", new File([imageBytes("image/png", bytes)], "a.png", { type: "image/png" }));
  form.append("thumb", new File([imageBytes("image/jpeg", [9])], "t.jpg", { type: "image/jpeg" }));
  return form;
}

function directDetails() {
  const form = new FormData();
  const fields = { type: "image/png", original_bytes: "4", thumb_bytes: "1", display_bytes: "2", album: "", width: "40", height: "30" };
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
}

const countRows = (table: string) => env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE event_id = ?`).bind(eventId).first<number>("n");
const guestsCounted = () => env.DB.prepare("SELECT COUNT(DISTINCT guest_id) AS n FROM photos WHERE event_id = ?").bind(eventId).first<number>("n");

describe("a sender the event page never gave a guest id", () => {
  it("is told to reload instead of being counted as a new guest with each photo", async () => {
    for (const bytes of [[1], [2], [3]]) {
      const refused = await call("/photos", "guest_name=Script", photo(bytes));
      expect(refused.status).toBe(403);
      expect(await refused.text()).toBe(RELOAD);
      expect(refused.headers.get("set-cookie") ?? "").not.toContain("guest_id_");
    }
    expect(await countRows("photos")).toBe(0);
  });

  it("is refused on the straight-to-storage path too, and takes no room in the event", async () => {
    const refused = await call("/photos/direct", "guest_name=Script", directDetails(), DIRECT_ON);
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe(RELOAD);
    expect(await countRows("pending_uploads")).toBe(0);
  });

  it("is refused when claiming a photo the event already has", async () => {
    const refused = await call("/photos/known", "guest_name=Script", JSON.stringify({ hash: "a".repeat(64) }));
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe(RELOAD);
  });

  it("gets in as one guest once it carries the id the page gave it", async () => {
    const ann = `guest_name=Ann; ${await signedGuestCookie(token, ANN_ID)}`;
    expect((await call("/photos", ann, photo([1]))).status).toBe(201);
    expect((await call("/photos", ann, photo([2]))).status).toBe(201);
    expect((await call("/photos/direct", ann, directDetails(), DIRECT_ON)).status).toBe(201);
    expect(await guestsCounted()).toBe(1);
  });
});

describe("with straight-to-storage uploads switched off", () => {
  it("says so in plain words, so the page can tell it from a link that stopped working", async () => {
    const off = await call("/photos/direct", `guest_name=Ann; guest_id_${token}=${ANN_ID}`, directDetails());
    expect(off.status).toBe(404);
    expect(off.headers.get("content-type")).toContain("text/plain");
    expect((await off.text()).startsWith("<")).toBe(false);
  });
});
