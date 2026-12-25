import { textWithCss } from "./stylesheet";
import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageBytes, imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
let uploadCount = 0;
const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

async function addEvent(token: string) {
  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind("h@example.com", "Party", "2026-06-01", token, Date.now())
    .run();
}

async function upload(token: string, name: string) {
  const body = new FormData();
  body.append("original", new File([imageBytes("image/jpeg", [++uploadCount, 0, 0, 0])], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", jpeg(3));
  const response = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, {
    method: "POST",
    body,
    headers: { cookie: `guest_name=${name}; ${await signedGuestCookie(token, crypto.randomUUID())}` },
  });
  return ((await response.json()) as { id: string }).id;
}

describe("photo grid", () => {
  it("has a fixed Add photos button wired to a multi-image picker", async () => {
    const token = "a".repeat(32);
    await addEvent(token);
    const response = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Zoe" } });
    const page = await textWithCss(response);
    expect(page).toContain('id="add"');
    expect(page).toContain('aria-label="Add photos or videos"');
    expect(page).toContain("<svg");
    expect(page).toContain('accept="image/*,video/*" multiple');
    expect(page).toContain("body.event #add { grid-column: 2; grid-row: 1; width: 72px; height: 72px;");
    expect(page).not.toContain("style=");
    expect(page).toMatch(/<script type="module" src="\/assets\/upload\.[0-9a-f]+\.js"/);
  });

  it("shows a 000 counter and a shutter hint when the event has no photos", async () => {
    const token = "9".repeat(32);
    await addEvent(token);
    const page = await textWithCss(await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Zoe" } }));
    expect(page).toContain('aria-label="0 photos">000</span>');
    expect(page).toContain('<div id="empty"><h2>No photos yet</h2><p>Tap the + button to add the first one.</p></div>');
    expect(page).not.toContain("#1f4fd8");
  });

  it("stacks the first-upload message above the upload progress instead of over it", async () => {
    const token = "c".repeat(32);
    await addEvent(token);
    const page = await textWithCss(await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Zoe" } }));
    expect(page).toMatch(/<div id="progress">\s*<p id="status" hidden><\/p>\s*<p id="upload-announce" role="status"><\/p>/);
    const bottomOf = (selector: string) => Number(page.split(`${selector} { bottom: calc(`)[1]?.split("px")[0]);
    const aboveBar = bottomOf("body.event #toast");
    const aboveStatus = bottomOf("body.event:has(:where(#status:not([hidden]))) #toast");
    const aboveRetry = bottomOf("body.event:has(:where(#status button)) #toast");
    expect(aboveBar).toBeGreaterThan(107);
    expect(aboveStatus).toBeGreaterThan(aboveBar + 40);
    expect(aboveRetry).toBeGreaterThan(aboveStatus);
  });

  it("lists thumbnails newest first, with uploader names", async () => {
    const token = "3".repeat(32);
    await addEvent(token);
    const first = await upload(token, "Ann");
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await upload(token, "Bob");
    const response = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Zoe" } });
    const page = await textWithCss(response);
    const a = page.indexOf(`${first}/thumb`);
    const b = page.indexOf(`${second}/thumb`);
    expect(b).toBeGreaterThan(-1);
    expect(a).toBeGreaterThan(b);
    expect(page).toContain('loading="eager"');
    expect(page).toContain('data-name="Bob"');
    expect(page).not.toContain("<figcaption");
    expect(page).toContain("aspect-ratio: 1; object-fit: cover");
    expect(page).toContain("repeat(3, 1fr); gap: 2px");
    expect(page).toContain('id="who"');
    expect(page).not.toContain(`${first}/original`);
  });

  it("serves files only for the event's own token", async () => {
    const token = "5".repeat(32);
    const other = "4".repeat(32);
    await addEvent(token);
    await addEvent(other);
    const id = await upload(token, "Ann");
    const ok = await exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/thumb`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/jpeg");
    expect((await ok.arrayBuffer()).byteLength).toBe(3);
    const full = await exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/original`);
    expect((await full.arrayBuffer()).byteLength).toBe(7);
    const wrongEvent = await exports.default.fetch(`${ORIGIN}/e/${other}/photos/${id}/thumb`);
    expect(wrongEvent.status).toBe(404);
    const unknown = await exports.default.fetch(`${ORIGIN}/e/${"9".repeat(32)}/photos/${id}/thumb`);
    expect(unknown.status).toBe(404);
  });

  it("serves byte ranges of an original and rejects invalid ones", async () => {
    const token = "8".repeat(32);
    await addEvent(token);
    const id = await upload(token, "Ann");
    const url = `${ORIGIN}/e/${token}/photos/${id}/original`;
    const full = await exports.default.fetch(url);
    expect(full.headers.get("accept-ranges")).toBe("bytes");
    const all = new Uint8Array(await full.arrayBuffer());

    const middle = await exports.default.fetch(url, { headers: { range: "bytes=1-3" } });
    expect(middle.status).toBe(206);
    expect(middle.headers.get("content-range")).toBe("bytes 1-3/7");
    expect([...new Uint8Array(await middle.arrayBuffer())]).toEqual([...all.slice(1, 4)]);

    const open = await exports.default.fetch(url, { headers: { range: "bytes=4-" } });
    expect(open.status).toBe(206);
    expect(open.headers.get("content-range")).toBe("bytes 4-6/7");
    expect([...new Uint8Array(await open.arrayBuffer())]).toEqual([...all.slice(4)]);

    const invalid = await exports.default.fetch(url, { headers: { range: "bytes=9-12" } });
    expect(invalid.status).toBe(416);
    expect(invalid.headers.get("content-range")).toBe("bytes */7");

    const wrongEvent = await exports.default.fetch(`${ORIGIN}/e/${"7".repeat(32)}/photos/${id}/original`, { headers: { range: "bytes=1-3" } });
    expect(wrongEvent.status).toBe(404);
  });

  it("downloads the original with a filename only when asked, and renders a viewer", async () => {
    const token = "6".repeat(32);
    await addEvent(token);
    const id = await upload(token, "Ann");
    const base = `${ORIGIN}/e/${token}/photos/${id}/original`;
    const plain = await exports.default.fetch(base);
    expect(plain.headers.get("content-disposition")).toBeNull();
    const saved = await exports.default.fetch(`${base}?download=1`);
    expect(saved.headers.get("content-disposition")).toBe(`attachment; filename="party-${id.slice(0, 8)}.jpg"; filename*=UTF-8''party-${id.slice(0, 8)}.jpg`);
    const other = await exports.default.fetch(`${ORIGIN}/e/${"7".repeat(32)}/photos/${id}/original?download=1`);
    expect(other.status).toBe(404);
    const page = await textWithCss(await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Zoe" } }));
    expect(page).toContain(`data-id="${id}"`);
    expect(page).toContain('id="viewer"');
    expect(page).toContain('id="stage"');
    expect(page).toContain("scroll-snap-type: x mandatory");
    expect(page).toContain("touch-action: pan-x;");
    const guestUrl = /src="(\/assets\/guest\.[0-9a-f]+\.js)"/.exec(page)![1]!;
    expect(await textWithCss(await exports.default.fetch(`${ORIGIN}${guestUrl}`))).toContain('addEventListener("pointerup"');
  });
});

describe("event header", () => {
  it("is sticky, blurred, and shows the name and photo count", async () => {
    const token = "b".repeat(32);
    await addEvent(token);
    await upload(token, "Zoe");
    await upload(token, "Zoe");
    const response = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Zoe" } });
    const page = await textWithCss(response);
    expect(page).toContain('<header id="top">');
    expect(page).toContain("position: sticky");
    expect(page).toContain("backdrop-filter: blur");
    expect(page).toContain("env(safe-area-inset-top)");
    expect(page).toContain('<span id="counter" role="img" aria-label="2 photos">002</span>');
    expect(page).toContain('<p id="dateline">Mon 1 Jun</p>');
    expect(page).toContain('<span class="live-dot" aria-hidden="true"></span><span id="counter"');
    expect(page).toContain('aria-label="2 photos">002</span><span class="count-word" aria-hidden="true">photos</span>');
    expect(page).not.toContain('href="/fonts/wrapper-800.woff2" as="font"');
  });
});
