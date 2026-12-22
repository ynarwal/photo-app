import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const HOST = "session=s-event-band";
const GUEST = "guest_name=Ann";

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function addEvent(token: string, opts: { note?: string; justMe?: boolean } = {}) {
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash("s-event-band"), "band@example.com", Date.now() + 3600_000)
    .run();
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, welcome_note, just_me) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind("band@example.com", "Band", "2026-06-01", token, Date.now(), opts.note ?? null, opts.justMe ? 1 : 0)
    .run();
}

async function page(token: string, cookie: string) {
  return (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie } })).text();
}

const header = (html: string) => html.slice(html.indexOf('<header id="top">'), html.indexOf("</header>"));

describe("event band", () => {
  it("puts the name button and Download all in the band instead of a menu", async () => {
    const token = "d1".repeat(16);
    await addEvent(token);
    const html = await page(token, GUEST);
    expect(html).not.toContain("menu-btn");
    expect(html).not.toContain("menu-sheet");
    expect(header(html)).toContain('id="me"');
    expect(header(html)).toContain(`id="download-all" class="needs-photos" hidden href="/e/${token}/photos.zip"`);
  });

  it("shows days left to the host but not to guests", async () => {
    const token = "d2".repeat(16);
    await addEvent(token);
    expect(header(await page(token, GUEST))).not.toContain("days-left");
    expect(header(await page(token, HOST))).toContain('<span id="days-left">');
  });

  it("keeps the name button for view-only guests while hiding the shutter", async () => {
    const token = "d3".repeat(16);
    await addEvent(token, { justMe: true });
    const html = await page(token, GUEST);
    expect(header(html)).toContain('aria-label="Change your name, now Ann"');
    expect(html).toContain('id="add" aria-label="Add photos or videos" hidden');
  });

  it("puts a Take a photo button beside the shutter, hidden for view-only guests and in the host's preview", async () => {
    const token = "e3".repeat(16);
    const justMe = "e4".repeat(16);
    await addEvent(token);
    await addEvent(justMe, { justMe: true });
    const camera = 'id="camera" aria-label="Take a photo"';
    expect(await page(token, GUEST)).toContain(`${camera}>`);
    expect(await page(justMe, GUEST)).toContain(`${camera} hidden`);
    const preview = await (await exports.default.fetch(`${ORIGIN}/e/${token}?preview=1`, { headers: { cookie: `${HOST}; ${GUEST}` } })).text();
    expect(preview).toContain("Guest preview");
    expect(preview).toContain(`${camera} hidden`);
  });

  it("keeps the Guestbook tab reachable in an empty event now that there is no menu", async () => {
    const withGuestbook = "d8".repeat(16);
    const justMe = "d9".repeat(16);
    await addEvent(withGuestbook);
    await addEvent(justMe, { justMe: true });
    expect(await page(withGuestbook, GUEST)).toContain('<nav id="tabs" aria-label="Photos">');
    expect(await page(justMe, GUEST)).toContain('<nav id="tabs" aria-label="Photos" hidden');
  });

  it("starts each name with its first whole character, even a joined emoji", async () => {
    const token = "d4".repeat(16);
    await addEvent(token);
    const family = "👩‍👩‍👧";
    const html = await page(token, `guest_name=${encodeURIComponent(`${family} Ola`)}`);
    expect(header(html)).toContain(`id="me-initial" aria-hidden="true">${family}</span>`);
  });
});

describe("welcome note tile", () => {
  it("sits in the roll ahead of the photos, with its dismissal decided before the grid", async () => {
    const token = "d5".repeat(16);
    await addEvent(token, { note: "Snap everything" });
    const html = await page(token, GUEST);
    const roll = html.indexOf('<div id="roll">');
    const note = html.indexOf('<article class="welcome" id="welcome"');
    const dismissed = html.indexOf('classList.add("welcome-dismissed")');
    expect(roll).toBeGreaterThan(html.indexOf("</header>"));
    expect(note).toBeGreaterThan(roll);
    expect(dismissed).toBeGreaterThan(note);
    expect(html.indexOf('<div id="grid">')).toBeGreaterThan(dismissed);
    expect(html).toContain('<button type="button" id="welcome-dismiss">Got it</button>');
  });

  it("spans the full row when the note is long", async () => {
    const token = "d6".repeat(16);
    await addEvent(token, { note: "x".repeat(141) });
    expect(await page(token, GUEST)).toContain('<article class="welcome long" id="welcome"');
  });

  it("starts hidden when the page loads with Mine selected", async () => {
    const token = "da".repeat(16);
    await addEvent(token, { note: "Hello" });
    const html = await (await exports.default.fetch(`${ORIGIN}/e/${token}?mine=1`, { headers: { cookie: GUEST } })).text();
    expect(html).toContain('<article class="welcome filtered" id="welcome"');
  });

  it("is absent when the host wrote no note", async () => {
    const token = "d7".repeat(16);
    await addEvent(token);
    expect(await page(token, GUEST)).not.toContain('id="welcome"');
  });

  it("labels the tile with the signature, or the hosts when unset", async () => {
    const token = "e1".repeat(16);
    await addEvent(token, { note: "Hello" });
    expect(await page(token, GUEST)).toContain("From the hosts</h2>");
    await env.DB.prepare("UPDATE events SET welcome_signature = 'Maya and Theo' WHERE share_token = ?").bind(token).run();
    expect(await page(token, GUEST)).toContain("From Maya and Theo</h2>");
  });

  it("saves a signature from the host form and rejects one over 40 characters", async () => {
    const token = "e2".repeat(16);
    await addEvent(token, { note: "Hello" });
    const row = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>();
    const save = (signature: string) =>
      exports.default.fetch(`${ORIGIN}/host/events/${row!.id}/welcome`, {
        method: "POST",
        headers: { cookie: HOST },
        body: new URLSearchParams({ note: "Hello", signature }),
        redirect: "manual",
      });
    expect((await save("x".repeat(41))).status).toBe(400);
    expect((await save("Maya and Theo")).status).toBe(303);
    expect(await page(token, GUEST)).toContain("From Maya and Theo</h2>");
  });
});
