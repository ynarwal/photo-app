import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const EMAIL = "logo@example.com";
const HOST = "session=s-logo";
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function addEvent(token: string, plan: string): Promise<number> {
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash("s-logo"), EMAIL, Date.now() + 3600_000)
    .run();
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
    .bind(EMAIL, "Logo party", "2026-06-01", token, Date.now(), plan)
    .first<{ id: number }>();
  return row!.id;
}

function uploadLogo(id: number, file: File) {
  const form = new FormData();
  form.append("logo", file);
  return exports.default.fetch(`${ORIGIN}/host/events/${id}/logo`, { method: "POST", headers: { cookie: HOST }, body: form, redirect: "manual" });
}

const pngFile = () => new File([PNG_BYTES], "logo.png", { type: "image/png" });

async function storedLogo(id: number): Promise<string | null> {
  const row = await env.DB.prepare("SELECT logo FROM events WHERE id = ?").bind(id).first<{ logo: string | null }>();
  return row!.logo;
}

async function get(path: string, cookie = "") {
  return exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie }, redirect: "manual" });
}

const header = (html: string) => html.slice(html.indexOf('<header id="top"'), html.indexOf("</header>"));

describe("the band logo", () => {
  it("shows a paid event's logo in the guest page's band, served only through the event link", async () => {
    const token = "10".repeat(16);
    const id = await addEvent(token, "guests_25");

    const upload = await uploadLogo(id, pngFile());
    expect(upload.status).toBe(303);
    const logo = await storedLogo(id);
    expect(logo).toMatch(/^[0-9a-f]{32}$/);

    const page = await (await get(`/e/${token}`, "guest_name=Ann")).text();
    expect(header(page)).toContain('<header id="top" class="has-logo">');
    expect(header(page)).toContain(`<img class="band-logo" src="/e/${token}/logo/${logo}" alt="">`);

    const file = await get(`/e/${token}/logo/${logo}`);
    expect(file.status).toBe(200);
    expect(file.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(PNG_BYTES);

    const other = "11".repeat(16);
    await addEvent(other, "guests_25");
    const unknown = "0".repeat(32);
    for (const path of [`/e/${other}/logo/${logo}`, `/e/${unknown}/logo/${logo}`]) {
      const refused = await get(path, HOST);
      expect(refused.status, path).toBe(404);
      await refused.text();
    }
  });

  it("replaces and removes the logo, and the old file stops being served", async () => {
    const token = "12".repeat(16);
    const id = await addEvent(token, "before_pricing");
    await uploadLogo(id, pngFile());
    const first = await storedLogo(id);

    await uploadLogo(id, new File([new Uint8Array([1, 2, 3])], "logo.webp", { type: "image/webp" }));
    const second = await storedLogo(id);
    expect(second).not.toBe(first);
    expect(await env.PHOTOS.head(`events/${id}/logo/${first}`)).toBeNull();
    expect((await get(`/e/${token}/logo/${first}`)).status).toBe(404);
    expect((await get(`/e/${token}/logo/${second}`)).headers.get("content-type")).toBe("image/webp");

    const removed = await exports.default.fetch(`${ORIGIN}/host/events/${id}/logo/remove`, { method: "POST", headers: { cookie: HOST }, redirect: "manual" });
    expect(removed.status).toBe(303);
    expect(await storedLogo(id)).toBeNull();
    expect(await env.PHOTOS.head(`events/${id}/logo/${second}`)).toBeNull();
    expect(header(await (await get(`/e/${token}`, "guest_name=Ann")).text())).not.toContain("band-logo");
  });

  it("refuses a logo for a free event and leaves the setting off its host page", async () => {
    const token = "13".repeat(16);
    const id = await addEvent(token, "free");
    const res = await uploadLogo(id, pngFile());
    expect(res.status).toBe(403);
    expect(await storedLogo(id)).toBeNull();
    const listed = await env.PHOTOS.list({ prefix: `events/${id}/logo/` });
    expect(listed.objects).toEqual([]);
    const hostPage = await (await get(`/host/events/${id}/guest-page`, HOST)).text();
    expect(hostPage).toContain("Logo party");
    expect(hostPage).not.toContain('data-sheet="logo-sheet"');
    expect(hostPage).not.toContain('id="logo-sheet"');
  });

  it("offers the logo setting on a paid event's host page", async () => {
    const id = await addEvent("14".repeat(16), "guests_50");
    const hostPage = await (await get(`/host/events/${id}/guest-page`, HOST)).text();
    expect(hostPage).toContain('data-sheet="logo-sheet"');
    expect(hostPage).toContain('id="logo-sheet"');
    expect(hostPage).toContain(`action="/host/events/${id}/logo"`);
  });

  it("shows a paid event's logo on its slideshow's waiting screen, join card and QR card", async () => {
    const token = "16".repeat(16);
    const id = await addEvent(token, "guests_25");
    await uploadLogo(id, pngFile());
    const logo = await storedLogo(id);
    const page = await (await get(`/e/${token}/slideshow`)).text();
    const img = `<img class="logo" src="/e/${token}/logo/${logo}" alt="">`;
    expect(page.split(img)).toHaveLength(4);
    const between = (start: string, end: string) => page.slice(page.indexOf(start), page.indexOf(end));
    expect(between('<div id="empty"', 'id="highlights-fallback"')).toContain(img);
    expect(between('<div id="join"', 'id="card"')).toContain(img);
    expect(between('<div id="card"', 'id="controls"')).toContain(img);
  });

  it("leaves the logo off the slideshow of a paid event without one", async () => {
    const token = "17".repeat(16);
    await addEvent(token, "guests_25");
    const page = await (await get(`/e/${token}/slideshow`)).text();
    expect(page).toContain('<div id="join">');
    expect(page).not.toContain('class="logo"');
    expect(page).not.toContain("/logo/");
  });

  it("prints a paid event's logo on the cards, both faces of the table tent and the welcome sign's band", async () => {
    const token = "18".repeat(16);
    const id = await addEvent(token, "guests_25");
    await uploadLogo(id, pngFile());
    const img = `<img class="logo" src="/e/${token}/logo/${await storedLogo(id)}" alt="">`;
    const sheet = async (layout: string) => {
      const page = await (await get(`/host/events/${id}/cards?layout=${layout}`, HOST)).text();
      return page.slice(page.indexOf('<section class="sheet'), page.indexOf("</section>"));
    };

    const cards = await sheet("a6");
    expect(cards).toContain(`<div class="face has-logo">${img}<h2>Logo party</h2>`);
    expect(cards.split(img)).toHaveLength(2);

    const tent = await sheet("tent");
    expect(tent).toContain(`<div class="face flip has-logo">`);
    expect(tent.split(`<div class="title">${img}<h2>Logo party</h2></div>`)).toHaveLength(3);

    const sign = await sheet("a4");
    expect(sign).toContain(`<div class="band has-logo">${img}Share your photos</div>`);
    expect(sign.split(img)).toHaveLength(2);
  });

  it("prints the kit of an event without a logo as before", async () => {
    const token = "19".repeat(16);
    const id = await addEvent(token, "guests_25");
    for (const layout of ["a6", "tent", "a4"]) {
      const page = await (await get(`/host/events/${id}/cards?layout=${layout}`, HOST)).text();
      const sheet = page.slice(page.indexOf('<section class="sheet'), page.indexOf("</section>"));
      expect(sheet).toContain("<h2>Logo party</h2>");
      expect(sheet).not.toContain("logo");
      expect(sheet).not.toContain('class="title"');
    }
  });

  it("refuses files that aren't a PNG, JPEG, WebP or GIF image", async () => {
    const id = await addEvent("15".repeat(16), "guests_25");
    const svg = new File(["<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"], "logo.svg", { type: "image/svg+xml" });
    expect((await uploadLogo(id, svg)).status).toBe(415);
    expect((await uploadLogo(id, new File([], "empty.png", { type: "image/png" }))).status).toBe(413);
    expect(await storedLogo(id)).toBeNull();
  });
});

it("refuses a logo that says it is huge before reading it, and an empty one", async () => {
  const id = await addEvent("1f".repeat(16), "guests_25");
  const huge = await exports.default.fetch(`${ORIGIN}/host/events/${id}/logo`, {
    method: "POST",
    body: "x",
    headers: { cookie: HOST, "content-type": "multipart/form-data; boundary=zzz", "content-length": String(50 * 1024 * 1024) },
  });
  expect(huge.status).toBe(413);
  expect((await uploadLogo(id, new File([], "logo.png", { type: "image/png" }))).status).toBe(413);
  expect(await storedLogo(id)).toBeNull();
});
