import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { looksLikeImage } from "../src/features/photo-files/image-bytes";
import { imageBytes } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ANN = "aaaaaaaa-1111-1111-1111-111111111111";
const FLAG_ON: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://account.r2.example/bucket", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };
const ascii = (text: string) => [...new TextEncoder().encode(text)];

// The openings of the sample photos in e2e/photos, as an iPhone and an Android phone write them.
const IPHONE_HEIC = new Uint8Array([0, 0, 0, 0x24, ...ascii("ftypheic"), 0, 0, 0, 0, ...ascii("mif1MiPrmiafMiHBheic"), 0, 0, 4, 0x1d]);
const ANDROID_AVIF = new Uint8Array([0, 0, 0, 0x1c, ...ascii("ftypavif"), 0, 0, 0, 0, ...ascii("mif1avifmiaf"), 0, 0, 0, 0xd6, ...ascii("meta")]);
const HEIF_WITH_COMPATIBLE_BRAND = new Uint8Array([0, 0, 0, 0x18, ...ascii("ftypmsf1"), 0, 0, 0, 0, ...ascii("isomheic")]);
const MP4 = new Uint8Array([0, 0, 0, 0x18, ...ascii("ftypisom"), 0, 0, 2, 0, ...ascii("isommp41"), 0, 0, 0, 8]);
const HTML = new TextEncoder().encode("<!doctype html><script>alert(1)</script>");

describe("looksLikeImage", () => {
  it("accepts each type's real opening", () => {
    for (const type of ["image/jpeg", "image/png", "image/gif", "image/webp", "image/heic", "image/heif", "image/avif"]) expect(looksLikeImage(imageBytes(type, [1, 2, 3]), type), type).toBe(true);
    expect(looksLikeImage(new Uint8Array([...ascii("GIF87a"), 1]), "image/gif")).toBe(true);
    expect(looksLikeImage(IPHONE_HEIC, "image/heic")).toBe(true);
    expect(looksLikeImage(ANDROID_AVIF, "image/avif")).toBe(true);
    expect(looksLikeImage(HEIF_WITH_COMPATIBLE_BRAND, "image/heif")).toBe(true);
  });

  it("lets HEIC, HEIF and AVIF stand for each other, since phones label them loosely", () => {
    expect(looksLikeImage(IPHONE_HEIC, "image/heif")).toBe(true);
    expect(looksLikeImage(ANDROID_AVIF, "image/heic")).toBe(true);
  });

  it("refuses a file that opens like something else", () => {
    expect(looksLikeImage(imageBytes("image/png"), "image/jpeg")).toBe(false);
    expect(looksLikeImage(imageBytes("image/jpeg"), "image/png")).toBe(false);
    expect(looksLikeImage(imageBytes("image/heic"), "image/webp")).toBe(false);
    expect(looksLikeImage(new Uint8Array([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WAVE")]), "image/webp")).toBe(false);
    expect(looksLikeImage(MP4, "image/heic")).toBe(false);
    expect(looksLikeImage(HTML, "image/jpeg")).toBe(false);
    expect(looksLikeImage(new Uint8Array([0xff, 0xd8]), "image/jpeg")).toBe(false);
    expect(looksLikeImage(new Uint8Array(), "image/avif")).toBe(false);
    expect(looksLikeImage(imageBytes("image/jpeg"), "image/svg+xml")).toBe(false);
  });
});

let token = "";
let eventId = 0;
let cookie = "";

beforeEach(async () => {
  token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
    .bind("h@example.com", "Party", "2026-06-01", token, Date.now(), "guests_25")
    .first<{ id: number }>();
  eventId = row!.id;
  cookie = `guest_name=Ann; ${await signedGuestCookie(token, ANN)}`;
});

async function call(path: string, body: BodyInit | null, withEnv: Env = env) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`https://example.com/e/${token}${path}`, { method: "POST", headers: { cookie }, body }), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

const file = (bytes: Uint8Array, type: string) => new File([bytes], "a", { type });
const JPEG = file(imageBytes("image/jpeg", [1, 2, 3]), "image/jpeg");

async function upload(files: { original: File; thumb?: File; display?: File }) {
  const form = new FormData();
  form.append("original", files.original);
  form.append("thumb", files.thumb ?? JPEG);
  if (files.display) form.append("display", files.display);
  return call("/photos", form);
}

async function storedNothing() {
  const photos = await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first<number>("n");
  const pending = await env.DB.prepare("SELECT COUNT(*) AS n FROM pending_uploads WHERE event_id = ?").bind(eventId).first<number>("n");
  const files = await env.PHOTOS.list({ prefix: `events/${eventId}/` });
  return photos === 0 && pending === 0 && files.objects.length === 0;
}

describe("a photo sent through the Worker", () => {
  it("is stored when each file opens like what it claims to be", async () => {
    const response = await upload({ original: file(imageBytes("image/png", [9]), "image/png"), display: JPEG });
    expect(response.status).toBe(201);
    expect(await storedNothing()).toBe(false);
  });

  it("is refused, and nothing is stored, when the original is text or HTML sent as a JPEG", async () => {
    for (const text of [new TextEncoder().encode("just some notes"), HTML]) {
      const response = await upload({ original: file(text, "image/jpeg") });
      expect(response.status).toBe(415);
      expect(await response.text()).toContain("Only images are allowed.");
    }
    expect(await storedNothing()).toBe(true);
  });

  it("is refused when a PNG is sent as a JPEG", async () => {
    expect((await upload({ original: file(imageBytes("image/png"), "image/jpeg") })).status).toBe(415);
    expect(await storedNothing()).toBe(true);
  });

  it("is refused when its thumbnail or screen-sized copy isn't really a JPEG", async () => {
    const png = file(imageBytes("image/png"), "image/jpeg");
    expect((await upload({ original: JPEG, thumb: png })).status).toBe(415);
    expect((await upload({ original: JPEG, display: png })).status).toBe(415);
    expect(await storedNothing()).toBe(true);
  });
});

describe("a photo sent straight to storage", () => {
  type Started = { id: string; original: { url: string }; thumb: { url: string }; display: { url: string } };

  async function send(files: Record<"original" | "thumb" | "display", Uint8Array>, type: string) {
    const form = new FormData();
    const fields = { type, original_bytes: String(files.original.length), thumb_bytes: String(files.thumb.length), display_bytes: String(files.display.length), album: "" };
    for (const [name, value] of Object.entries(fields)) form.append(name, value);
    const started = (await (await call("/photos/direct", form, FLAG_ON)).json()) as Started;
    for (const kind of ["original", "thumb", "display"] as const) await env.PHOTOS.put(new URL(started[kind].url).pathname.replace("/bucket/", ""), files[kind]);
    return call(`/photos/direct/${started.id}`, null, FLAG_ON);
  }

  const jpeg = imageBytes("image/jpeg", [4, 5]);

  it("is recorded when its files open like what they claim to be", async () => {
    expect((await send({ original: imageBytes("image/webp", [1]), thumb: jpeg, display: jpeg }, "image/webp")).status).toBe(201);
  });

  it("is refused once it arrives, and its files and held room are dropped, when a file isn't what it claims to be", async () => {
    expect((await send({ original: HTML, thumb: jpeg, display: jpeg }, "image/jpeg")).status).toBe(415);
    expect((await send({ original: jpeg, thumb: imageBytes("image/png"), display: jpeg }, "image/jpeg")).status).toBe(415);
    expect((await send({ original: jpeg, thumb: jpeg, display: HTML }, "image/jpeg")).status).toBe(415);
    expect(await storedNothing()).toBe(true);
  });
});

describe("a video clip", () => {
  function details(still: File) {
    const form = new FormData();
    const fields = { type: "video/mp4", original_bytes: "100", clip_bytes: "0", duration_ms: "12000", album: "", thumb: JPEG, display: still };
    for (const [name, value] of Object.entries(fields)) form.append(name, value);
    return form;
  }

  it("is refused when its picture isn't really a JPEG", async () => {
    expect((await call("/clips", details(JPEG))).status).toBe(201);
    expect((await call("/clips", details(file(HTML, "image/jpeg")))).status).toBe(415);
  });
});
