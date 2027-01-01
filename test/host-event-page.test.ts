import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { servedStylesheet } from "../src";
import { CONTACT_ADDRESS } from "../src/core/html";

const ORIGIN = "https://example.com";

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string, token: string) {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

const page = (id: number | string, cookie?: string, path = "") =>
  exports.default.fetch(`${ORIGIN}/host/events/${id}${path}`, { headers: cookie ? { cookie } : {}, redirect: "manual" });

const SUBPAGES = ["/guest-page", "/settings", "/stats"];

describe("host event page", () => {
  it("redirects creating an event to its page, which shows the link, QR and actions", async () => {
    const cookie = await signIn("page1@example.com", "tok-page-1");
    const created = await exports.default.fetch(`${ORIGIN}/host`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ name: "Garden party", date: "2026-08-01" }),
    });
    expect(created.status).toBe(303);
    const row = await env.DB.prepare("SELECT id, share_token FROM events WHERE host_email = ?")
      .bind("page1@example.com")
      .first<{ id: number; share_token: string }>();
    expect(created.headers.get("location")).toBe(`/host/events/${row!.id}`);

    const response = await page(row!.id, cookie);
    const body = await response.text();
    expect(response.status).toBe(200);
    expect(body).toContain("Garden party");
    expect(body).toContain("Sat 1 Aug");
    expect(body).toContain(`href="/e/${row!.share_token}" aria-label="Open event">Open`);
    expect(body).toContain(`http://localhost:8787/e/${row!.share_token}`);
    expect(body).toContain("Copy link");
    expect(body).toContain("<svg");
    const settings = await (await page(row!.id, cookie, "/settings")).text();
    expect(settings).toContain("Keep photos longer");
    expect(settings).not.toContain("Extend by 30 days");
    expect(settings).toContain("Revoke link");
  });

  it("groups the page into Share, Settings and Event cards with one primary button", async () => {
    const cookie = await signIn("page-cards@example.com", "tok-page-cards");
    const row = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Cards', '2026-06-01', ?, ?) RETURNING id",
    )
      .bind("page-cards@example.com", "c".repeat(32), Date.now())
      .first<{ id: number }>();
    const sheets = ["You can only do this once.", "Printed QR codes and shared links will stop working"];
    const pages: { path: string; texts: string[]; labels: number; pills: number }[] = [
      { path: "", texts: ["0 guests", "Share with guests", "Print kit"], labels: 1, pills: 1 },
      { path: "/guest-page", texts: ["Look"], labels: 1, pills: 1 },
      { path: "/settings", texts: ["Settings", "Extend by 30 days", "Danger", "Revoke link"], labels: 2, pills: 1 },
      { path: "/stats", texts: ["Stats"], labels: 1, pills: 1 },
    ];
    for (const { path, texts, labels, pills } of pages) {
      const body = await (await page(row!.id, cookie, path)).text();
      const at = [...texts, ...sheets].map((text) => body.indexOf(text, body.indexOf("<section class=\"event\">")));
      expect(at.every((i) => i >= 0), path).toBe(true);
      expect(at, path).toEqual([...at].sort((a, b) => a - b));
      expect(body.match(/<h2 class="section-label">/g) ?? [], path).toHaveLength(labels);
      expect(body.match(/class="pill"/g) ?? [], path).toHaveLength(pills);
      const outsideSheets = body.replace(/<dialog[\s\S]*?<\/dialog>/g, "").replace(/<div id="toast"[\s\S]*?<\/div>/, "");
      const buttons = outsideSheets.match(/<button [^>]*>/g) ?? [];
      expect(buttons.filter((b) => !/class="(secondary|copy|share|danger)[ "]/.test(b)), path).toEqual([]);
    }
  });

  it("says when Extend would move the expiry to and that it works once, and labels the chart", async () => {
    const cookie = await signIn("page-extend@example.com", "tok-page-extend");
    const created = Date.UTC(2026, 0, 1);
    const row = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, 'Extend', '2026-06-01', ?, ?, ?) RETURNING id",
    )
      .bind("page-extend@example.com", "f".repeat(32), created, Date.UTC(2026, 3, 1))
      .first<{ id: number }>();
    const body = await (await page(row!.id, cookie, "/settings")).text();
    const stats = await (await page(row!.id, cookie, "/stats")).text();
    const everyPage = [await (await page(row!.id, cookie)).text(), ...(await Promise.all(SUBPAGES.map(async (path) => (await page(row!.id, cookie, path)).text())))].join("");
    expect(body).toMatch(/Moves the expiry to Fri 1 May 2026\. You can only do this once\./);
    expect(stats).toContain("<span>12:00</span>");
    expect(stats).toContain('data-label="00:00: 0 photos"');
    expect(everyPage).not.toContain("Photos I'm in");
    expect(everyPage).not.toContain("wait in To review");
  });

  it("names each page in its title, and says what each QR code opens", async () => {
    const cookie = await signIn("page-names@example.com", "tok-page-names");
    const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, 'Lena and Tom', '2026-06-01', ?, ?, 'guests_25') RETURNING id")
      .bind("page-names@example.com", "ab".repeat(16), Date.now())
      .first<{ id: number }>();
    const pages = await Promise.all(["", ...SUBPAGES].map(async (path) => (await page(row!.id, cookie, path)).text()));
    const titles = pages.map((body) => /<title>([^<]*)<\/title>/.exec(body)?.[1]);
    expect(titles).toEqual(["Share · Lena and Tom", "Look · Lena and Tom", "Settings · Lena and Tom", "Stats · Lena and Tom"]);
    expect(pages[0]).toMatch(/role="img" aria-label="QR code for the event link">\s*<svg/);
    expect(pages[0]).toMatch(/role="img" aria-label="QR code for the slideshow">\s*<svg/);
  });

  it("shows Revoke link as a red row that opens a confirmation sheet", async () => {
    const cookie = await signIn("page-revoke@example.com", "tok-page-revoke");
    const row = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Revoke', '2026-06-01', ?, ?) RETURNING id",
    )
      .bind("page-revoke@example.com", "d".repeat(32), Date.now())
      .first<{ id: number }>();
    const body = await (await page(row!.id, cookie, "/settings")).text();
    expect(body).toMatch(/<button type="button" class="secondary setting-row destructive" data-sheet="revoke-sheet">.*?<span class="title">Revoke link<\/span>/);
    expect(body).toContain('<dialog id="revoke-sheet" class="sheet"');
    const sheet = body.slice(body.indexOf('<dialog id="revoke-sheet"'), body.indexOf("</dialog>", body.indexOf('<dialog id="revoke-sheet"')));
    expect(sheet).toContain(`<form method="post" action="/host/events/${row!.id}/revoke" class="revoke"><button type="submit" id="revoke-confirm" class="danger">`);
    expect(sheet).toContain("Revoke and make a new link");
    expect(body).not.toContain("confirm(");
    expect(body).not.toContain("button.danger.text");
  });

  it("gives the same 404 to other hosts, visitors and unknown ids", async () => {
    const owner = await signIn("page2@example.com", "tok-page-2");
    const other = await signIn("page3@example.com", "tok-page-3");
    const row = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Private', '2026-06-01', ?, ?) RETURNING id",
    )
      .bind("page2@example.com", "e".repeat(32), Date.now())
      .first<{ id: number }>();
    expect((await page(row!.id, owner)).status).toBe(200);

    const unknown = await page(999999, owner);
    expect(unknown.status).toBe(404);
    for (const response of [await page(row!.id, other), await page(row!.id)]) {
      expect(response.status).toBe(404);
      expect(await response.text()).toBe(await unknown.clone().text());
    }
  });
});

describe("host event header", () => {
  async function eventWithCover(email: string, token: string, withCover: boolean) {
    const cookie = await signIn(email, token);
    const shareToken = token.padEnd(32, "h");
    const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Header', '2026-06-01', ?, ?) RETURNING id")
      .bind(email, shareToken, Date.now())
      .first<{ id: number }>();
    if (withCover) {
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('cover-1', ?, 'Ann', 'image/jpeg', ?)").bind(row!.id, Date.now()).run();
      await env.DB.prepare("UPDATE events SET cover_photo_id = 'cover-1' WHERE id = ?").bind(row!.id).run();
    }
    return { id: row!.id, shareToken, cookie };
  }

  it("leads with the band, counter, days left and an Open event link, and keeps the QR in a sheet", async () => {
    const { id, shareToken, cookie } = await eventWithCover("hdr1@example.com", "tok-hdr-1", false);
    const body = await (await page(id, cookie)).text();
    const order = ['class="counter"', "90 days left", `href="/e/${shareToken}" aria-label="Open event">Open`, 'class="event-header"', "Share with guests", "Show QR code"].map((text) => body.indexOf(text));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(body).toContain('aria-label="0 photos">000<');
    expect(body).toContain('aria-label="0 photos">000<span class="count-word" aria-hidden="true">photos</span></span>');
    expect(body).toContain(".appbar .counter .count-word { margin-left: var(--space-sm); }");
    const qrAt = body.indexOf('<div class="qr">');
    expect(qrAt).toBeGreaterThan(body.indexOf('id="qr-sheet"'));
    expect(qrAt).toBe(body.lastIndexOf('<div class="qr">'));
  });

  it("shows the days left once, and offers Extend under the cover only near expiry", async () => {
    const { id, cookie } = await eventWithCover("hdr-once@example.com", "tok-hdr-once", false);
    const body = await (await page(id, cookie)).text();
    expect(body.split("90 days left").length - 1).toBe(1);
    expect(body).not.toContain("Expires in");
    expect(body).not.toContain('class="extend-soon"');

    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?")
      .bind(Date.now() + 5 * 24 * 60 * 60 * 1000, id)
      .run();
    const soon = await (await page(id, cookie)).text();
    expect(soon.split("days left").length - 1).toBe(1);
    expect(soon).not.toContain("Expires");
    expect(soon).toContain('class="extend-soon" data-sheet="extend-sheet"');
  });

  it("keeps the cover box inside the column and makes Open event 44px tall", async () => {
    const { id, cookie } = await eventWithCover("hdr-fit@example.com", "tok-hdr-fit", false);
    const body = await (await page(id, cookie)).text();
    expect(body).toMatch(/\.event-header \{ margin: 0 0 24px;/);
    expect(body).not.toMatch(/\.event-header \{[^}]*-16px/);
    expect(body).toMatch(/#section-nav a\.pill \{[^}]*min-height: 44px/);
  });

  it("names the way to the photos on the share card, and tells the host to note the password down", async () => {
    const { id, shareToken, cookie } = await eventWithCover("hdr-photos@example.com", "tok-hdr-photos", false);
    const body = await (await page(id, cookie)).text();
    expect(body).toMatch(new RegExp(`<a class="secondary action" id="manage-photos" href="/e/${shareToken}">.*?Manage photos</a>`, "s"));
    expect(body).toContain("We can’t show it again, so note it down.");
  });

  it("ends every host page with help, pricing, privacy and terms links that are 44px tall and not printed", async () => {
    const { id, cookie } = await eventWithCover("hdr-footer@example.com", "tok-hdr-footer", false);
    const home = await exports.default.fetch(`${ORIGIN}/host`, { headers: { cookie } });
    const pages = [home, ...(await Promise.all(["", ...SUBPAGES, "/cards"].map((path) => page(id, cookie, path))))];
    for (const response of pages) {
      const html = await response.text();
      expect(html, response.url).toContain(`</main><footer class="host-footer"><a href="mailto:${CONTACT_ADDRESS}">Help</a><a href="/pricing">Pricing</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></footer>`);
    }
    const { css } = servedStylesheet();
    expect(css).toMatch(/\.host-footer a \{[^}]*min-width: 44px; min-height: 44px;/);
    expect(css).toContain("@media print { .host-footer { display: none; } }");
  });

  it("keeps Open event in the sticky row of every page, beside the page links", async () => {
    const { id, shareToken, cookie } = await eventWithCover("hdr-sticky@example.com", "tok-hdr-sticky", false);
    for (const path of ["", ...SUBPAGES]) {
      const html = await (await page(id, cookie, path)).text();
      const nav = html.match(/<nav id="section-nav"[^>]*>(.*?)<\/nav>/s)![1]!;
      expect(nav, path).toContain(`</div><a class="pill" href="/e/${shareToken}" aria-label="Open event">Open</a>`);
    }
    const body = await (await page(id, cookie)).text();
    expect(body).toMatch(/#section-nav \{ position: sticky; top: 0;[^}]*display: flex;/);
    expect(body).not.toContain("share-buttons button.copy {");
  });

  it("draws the share and stats cards as Studio panels", async () => {
    const { id, cookie } = await eventWithCover("hdr-panel@example.com", "tok-hdr-panel", false);
    const body = await (await page(id, cookie)).text();
    expect(body).toContain("body.host .sharecard, body.host .card.stats { margin: 0 0 var(--space-md); padding: 20px; border: 0; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); }");
    expect(servedStylesheet().css).toContain("button.secondary, button.copy, button.share { background: var(--raised); color: var(--fg); border-color: var(--hairline); box-shadow: var(--shadow-key); }");
    expect(body).toContain(".sharecard .action { min-height: 56px; padding: 0; box-shadow: none; color: var(--fg); font: 600 14px/1.3 var(--font); }");
    expect(body).toContain(".paid-only .plan-stamp { flex: none; display: inline-flex; align-items: center; height: 22px; padding: 0 7px; border: 0; border-radius: var(--radius-button); background: var(--gold); color: var(--on-gold); font: 500 12px/1 var(--mono); letter-spacing: normal; text-transform: none; }");
    expect(body).toContain(".qr .tile { background: #fff; border-radius: var(--radius-control); padding: 6px;");
  });

  it("puts the QR code and the link only in the QR code sheet, with the link's host in a quieter ink", async () => {
    const { id, cookie } = await eventWithCover("hdr-qr@example.com", "tok-hdr-qr", false);
    const body = await (await page(id, cookie)).text();
    const card = body.slice(body.indexOf('id="share"'), body.indexOf('id="qr-sheet"'));
    const sheet = body.slice(body.indexOf('id="qr-sheet"'));
    expect(card).not.toContain('class="link"');
    expect(card).not.toContain('class="tile"');
    expect(card).toContain('id="show-qr"');
    expect(body).toContain(".share-buttons { display: flex; gap: var(--space-sm); margin: 0 0 var(--space-md); }");
    expect(card).toContain('class="copy icon" data-link="');
    expect(sheet).toMatch(/<div class="tile" role="img" aria-label="QR code for the event link">\s*<svg/);
    expect(sheet).toMatch(/<span class="link-host">[^<\/]+<\/span><span class="link-path">\/e\/[^<]+…[^<]+<\/span>/);
    expect(body).toMatch(/#qr-sheet \.link \{[^}]*font: 500 15px\/1\.5 var\(--mono\);[^}]*overflow-wrap: anywhere;/);
    expect(body).toContain("#qr-sheet .link .link-host { color: var(--faint); }");
  });

  it("draws the cover as a 40px circle in a 48px tap area, and makes Open event the primary button", async () => {
    const { id, cookie } = await eventWithCover("hdr-studio@example.com", "tok-hdr-studio", false);
    const body = await (await page(id, cookie)).text();
    expect(body).toContain("#cover-change-hero img { display: block; width: 100%; height: 100%; border-radius: 50%; object-fit: cover; }");
    expect(body, "a portrait photo must not stretch the circle").toMatch(/#cover-change-hero \{[^}]*grid-template: 100% \/ 100%;/);
    expect(body).toMatch(/#cover-change-hero \{ position: relative;[^}]*width: 40px; height: 40px;[^}]*border-radius: 50%;/);
    expect(body).toContain('#cover-change-hero::after { content: ""; position: absolute; inset: -4px; }');
    expect(body).toMatch(/#cover-change-hero \.badge \{[^}]*width: 20px; height: 20px; border-radius: 50%; background: var\(--fg\); color: var\(--bg\); \}/);
    expect(body).toMatch(/\.event-header \.guest-count \{[^}]*color: var\(--muted\); font: 400 13px\/1\.5 var\(--font\); font-variant-numeric: tabular-nums; \}/);
    expect(body).toMatch(/#section-nav a\.pill \{[^}]*border-radius: var\(--radius-button\); background: var\(--accent\);/);
    expect(servedStylesheet().css).toContain("body.host a.pill { color: var(--accent-fg); }");
    expect(body).toMatch(/\.event-header \.extend-soon \{[^}]*min-height: 44px;[^}]*border-radius: var\(--radius-button\); background: var\(--raised\); box-shadow: var\(--shadow-key\); color: var\(--fg\); font: 600 14px\/1 var\(--font\); \}/);
  });

  it("offers to add a cover beside the event's name when there are photos but no cover", async () => {
    const { id, cookie } = await eventWithCover("hdr2@example.com", "tok-hdr-2", false);
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('hdr2-photo', ?, 'Ann', 'image/jpeg', ?)").bind(id, Date.now()).run();
    const body = await (await page(id, cookie)).text();
    expect(body).toMatch(/<div id="cover-slot"><button type="button" id="cover-change-hero" class="no-cover" aria-haspopup="dialog" aria-label="Add a cover photo"><svg.*?<\/svg><\/button><\/div><h1>Header<\/h1>/s);
    expect(body).not.toContain("Change the cover photo");
    expect(body.match(/<span class="guest-count">([^<]*)</)?.[1]).toBe("Made before pricing · 1 guest");
  });

  it("shows no cover button while there are no photos to pick from", async () => {
    const { id, cookie } = await eventWithCover("hdr-nocover@example.com", "tok-hdr-nocover", false);
    const body = await (await page(id, cookie)).text();
    expect(body).toContain('<div id="cover-slot"></div><h1>Header</h1>');
    expect(body).toContain("body.host .appbar:has(#cover-change-hero) h1 { padding-left: 52px; }");
    expect(body).not.toContain("Add a cover photo");
    expect(body).not.toContain("Change the cover photo");
  });

  it("keeps the QR downloads and the slideshow QR in sheets, not in the share list", async () => {
    const { id, cookie } = await eventWithCover("hdr-sheets@example.com", "tok-hdr-sheets", false);
    const body = await (await page(id, cookie)).text();
    const qrSheetAt = body.indexOf('id="qr-sheet"');
    const slideshowSheetAt = body.indexOf('id="slideshow-sheet"');
    expect(qrSheetAt).toBeGreaterThan(body.indexOf('class="sharecard"'));
    expect(body.indexOf('id="download-qr"')).toBeGreaterThan(qrSheetAt);
    expect(body.indexOf('id="download-qr-png"')).toBeGreaterThan(qrSheetAt);
    expect(body.indexOf('id="slideshow-device"')).toBeGreaterThan(slideshowSheetAt);
    expect(body.indexOf('id="slideshow"')).toBeGreaterThan(slideshowSheetAt);
    expect(body).toContain('id="slideshow-open" data-sheet="slideshow-sheet"');
  });

  it("lines up the tickable checklist rows with the automatic ones on wide screens", async () => {
    const { id, cookie } = await eventWithCover("hdr-check@example.com", "tok-hdr-check", false);
    const body = await (await page(id, cookie)).text();
    expect(body).toContain("section.event form:not(.check-row) > button:not(.action)");
    expect(body).not.toMatch(/section\.event form > button:not\(\.action\)/);
  });

  it("shows the cover beside the event's name, small, as the button that changes it", async () => {
    const { id, shareToken, cookie } = await eventWithCover("hdr3@example.com", "tok-hdr-3", true);
    const body = await (await page(id, cookie)).text();
    const button = body.match(/<div id="cover-slot">(.*?)<\/div><h1>Header<\/h1>/s)?.[1];
    expect(button).toContain('aria-label="Change the cover photo"');
    expect(button).toContain(`<img src="/e/${shareToken}/photos/cover-1/thumb" alt=""`);
    expect(button).toMatch(/<span class="badge"><svg/);
    expect(body).not.toContain("cover-1/display");
    expect(body).not.toContain("Add a cover photo");
    for (const path of SUBPAGES) {
      const other = await (await page(id, cookie, path)).text();
      expect(other, path).not.toContain('id="cover-change-hero"');
      expect(other, `${path} keeps the welcome note's own cover control`).toContain('id="cover-change"');
    }
  });

  it("keeps row dividers on the line colour and the revoke icon red", async () => {
    const cookie = await signIn("dividers@example.com", "tok-dividers");
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("dividers@example.com", "Dividers", "2026-08-01", "dividers-token", Date.now())
      .run();
    const row = await env.DB.prepare("SELECT id FROM events WHERE host_email = ?")
      .bind("dividers@example.com")
      .first<{ id: number }>();
    const body = await (await page(row!.id, cookie)).text();
    expect(body).toContain("body.host .settings-group .setting-row, body.host .sharecard .action { border-top-color: var(--hairline); }");
    expect(body).toContain(".settings-group .setting-row.destructive svg:not(.chevron)");
  });
});
