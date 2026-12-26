import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { formatEventDate } from "../src/index";

const ORIGIN = "https://example.com";
const DAY_MS = 24 * 60 * 60 * 1000;

async function hostCookie(email: string) {
  const token = `list-${email}`;
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + DAY_MS).run();
  return `session=${token}`;
}

async function addEvent(email: string, name: string, date: string, token: string, wrapper = "cobalt") {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, wrapper) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(email, name, date, token, Date.now(), wrapper)
    .first<{ id: number }>();
  return row!.id;
}

async function addPhoto(eventId: number, id: string, createdAt: number) {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?)")
    .bind(id, eventId, createdAt)
    .run();
}

async function page(cookie: string) {
  return (await exports.default.fetch(`${ORIGIN}/host`, { headers: { cookie } })).text();
}

async function stylesheetFor(html: string) {
  const href = /<link rel="stylesheet" href="(\/assets\/styles\.[0-9a-f]+\.css)">/.exec(html)?.[1];
  return (await exports.default.fetch(`${ORIGIN}${href}`)).text();
}

function rowFor(html: string, name: string) {
  return html.split('<a class="row"').find((chunk) => chunk.includes(`<strong>${name}</strong>`)) ?? "";
}

function luminance(hex: string) {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
}

function contrast(light: string, dark: string) {
  return (luminance(light) + 0.05) / (luminance(dark) + 0.05);
}

describe("host event list", () => {
  it("styles the New event button as a pill", async () => {
    const html = await page(await hostCookie("pill@example.com"));
    expect(html).toMatch(/body\.host a\.new-event \{[^}]*border-radius: var\(--radius-button\)/);
  });

  it("draws each event as a Studio card with plain badges and primary new event buttons", async () => {
    const html = await page(await hostCookie("studio@example.com"));
    const css = await stylesheetFor(html);
    expect(css).toMatch(/\.row-wrap \{[^}]*background: var\(--raised\); border-radius: var\(--radius-control\); box-shadow: var\(--shadow-1\); \}/);
    expect(css).toMatch(/a\.row \.cover \{[^}]*width: 100%; aspect-ratio: 16 \/ 9;/);
    expect(css).toMatch(/a\.row strong \{ color: var\(--fg\); font: 600 19px\/1\.25 var\(--font\);[^}]*text-decoration: underline;/);
    expect(css).toMatch(/a\.row small \{[^}]*color: var\(--faint\); font: 400 13px\/1\.45 var\(--font\); font-variant-numeric: tabular-nums; \}/);
    expect(css).toContain(".row-wrap:has(.stamp) strong { color: var(--faint); }");
    expect(css).toMatch(/\.row-wrap \.tags small \{[^}]*height: 22px;[^}]*background: var\(--surface-2\); color: var\(--muted\); font: 500 12px\/1 var\(--mono\);/);
    expect(html).toMatch(/body\.host \.foot a \{[^}]*height: 44px;/);
    expect(css).toMatch(/\.row-wrap \.foot \{[^}]*border-top: 1px solid color-mix\(in srgb, var\(--hairline\) 50%, transparent\);/);
    expect(html).toMatch(/body\.host a\.new-event \{[^}]*min-height: 44px;[^}]*background: var\(--accent\); color: var\(--accent-fg\);/);
    expect(html).toMatch(/\.empty-state a\.start \{[^}]*min-height: 52px;[^}]*border-radius: var\(--radius-button\); background: var\(--accent\); color: var\(--accent-fg\); font: 600 17px\/1\.2 var\(--font\);/);
    expect(html).toContain(".who { margin: 0 0 var(--space-lg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--faint); font: 400 13px/1.5 var(--font); }");
    expect(html).not.toContain("--wrapper-cobalt); color: var(--print-white)");
  });

  it("marks only an event that is about to expire, with a gold days-left tag", async () => {
    const cookie = await hostCookie("soon@example.com");
    const add = (name: string, days: number) =>
      env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('soon@example.com', ?, '2026-01-01', ?, ?, ?)")
        .bind(name, crypto.randomUUID().replaceAll("-", ""), Date.now(), Date.now() + days * 24 * 3600_000)
        .run();
    await add("Closing", 4);
    await add("Open", 80);
    const html = await page(cookie);
    expect(rowFor(html, "Closing")).toContain('<small class="soon">4 days left</small>');
    const openWords = rowFor(html, "Open").replace(/^[^>]*>|<[^>]*>/g, " ");
    expect(openWords).toContain("Thu 1 Jan");
    expect(openWords).not.toMatch(/80|days/);
    expect(await stylesheetFor(html)).toMatch(/\.row-wrap \.tags \.soon \{ background: var\(--gold\); color: var\(--on-gold\); \}/);
  });

  it("makes Create event a large primary button on the new event page", async () => {
    const html = await (await exports.default.fetch(`${ORIGIN}/host/new`, { headers: { cookie: await hostCookie("new@example.com") } })).text();
    expect(html).toContain('form.card button[type="submit"] { width: 100%; min-height: 52px; margin: var(--space-lg) 0 0; border-radius: var(--radius-button); font: 600 17px/1.2 var(--font); }');
  });

  it("shows the cover, else the newest photo, else a letter on a neutral tile, whatever colour the event was once given", async () => {
    const email = "covers@example.com";
    const cookie = await hostCookie(email);
    const covered = await addEvent(email, "Covered", "2026-01-01", "a".repeat(32));
    await addPhoto(covered, "11111111-1111-1111-1111-111111111111", 1000);
    await addPhoto(covered, "22222222-2222-2222-2222-222222222222", 2000);
    await env.DB.prepare("UPDATE events SET cover_photo_id = ? WHERE id = ?").bind("11111111-1111-1111-1111-111111111111", covered).run();
    const uncovered = await addEvent(email, "Uncovered", "2026-01-02", "b".repeat(32));
    await addPhoto(uncovered, "33333333-3333-3333-3333-333333333333", 1000);
    await addPhoto(uncovered, "44444444-4444-4444-4444-444444444444", 2000);
    await addEvent(email, "Empty", "2026-01-03", "c".repeat(32), "plum");

    const html = await page(cookie);
    expect(rowFor(html, "Covered")).toContain(`/e/${"a".repeat(32)}/photos/11111111-1111-1111-1111-111111111111/thumb`);
    expect(rowFor(html, "Uncovered")).toContain(`/e/${"b".repeat(32)}/photos/44444444-4444-4444-4444-444444444444/thumb`);
    const empty = rowFor(html, "Empty");
    expect(empty).not.toContain("<img");
    expect(html).not.toMatch(/#6d2f7a|#1f4fd8/);
    expect(empty).toContain(">E<");
  });

  it("keeps the letter of an event without photos easy to read in both modes", async () => {
    const css = await stylesheetFor(await page(await hostCookie("letters@example.com")));
    const palettes = css.split("\n").filter((line) => /^(@media \(prefers-color-scheme: light\) \{ )?:root \{ color-scheme:/.test(line));
    expect(palettes).toHaveLength(2);
    expect(css).toMatch(/a\.row \.cover \{[^}]*background: var\(--surface-2\);[^}]*color: var\(--faint\); \}/);
    for (const palette of palettes) {
      const [tile = "", letter = ""] = ["surface-2", "faint"].map((name) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(palette)?.[1]);
      expect(Math.max(contrast(letter, tile), contrast(tile, letter)), palette.slice(0, 60)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each([0, 1, 12])("shows only the date and photo count for an event %i days away", async (daysAway) => {
    const email = `away-${daysAway}@example.com`;
    const cookie = await hostCookie(email);
    const date = new Date(Date.now() + daysAway * DAY_MS).toISOString().slice(0, 10);
    await addEvent(email, "Party", date, `a${daysAway}`.padEnd(32, "0"));

    const line = /<small>(.*?)<\/small>/.exec(rowFor(await page(cookie), "Party"))?.[1];
    expect(line?.replace(/<[^>]*>/g, "")).toBe(`${formatEventDate(date)} 0 photos`);
  });

  it("shows a sharp cover on a wide upcoming card and a thumbnail on a small past one", async () => {
    const email = "sizes@example.com";
    const cookie = await hostCookie(email);
    await addPhoto(await addEvent(email, "Next", "2099-01-01", "12".repeat(16)), "66666666-6666-6666-6666-666666666666", 1000);
    await addPhoto(await addEvent(email, "Last", "2026-01-01", "13".repeat(16)), "77777777-7777-7777-7777-777777777777", 1000);

    const html = await page(cookie);
    expect(rowFor(html, "Next")).toContain("/photos/66666666-6666-6666-6666-666666666666/display");
    expect(rowFor(html, "Last")).toContain("/photos/77777777-7777-7777-7777-777777777777/thumb");
  });

  it.each([
    { plan: "before_pricing", pill: null, canUpgrade: false },
    { plan: "free", pill: "Free", canUpgrade: true },
    { plan: "guests_50", pill: "50-guest plan", canUpgrade: true },
    { plan: "guests_100", pill: "Over 50 guests", canUpgrade: false },
    { plan: "guests_500", pill: "Over 50 guests", canUpgrade: false },
  ])("shows the $plan plan, and an Upgrade button only while a bigger one exists", async ({ plan, pill, canUpgrade }) => {
    const email = `${plan}@example.com`;
    const cookie = await hostCookie(email);
    const id = await addEvent(email, "Party", "2099-01-01", crypto.randomUUID().replaceAll("-", ""));
    await env.DB.prepare("UPDATE events SET plan = ? WHERE id = ?").bind(plan, id).run();

    const row = rowFor(await page(cookie), "Party");
    expect(/<small class="plan">([^<]*)<\/small>/.exec(row)?.[1] ?? null).toBe(pill);
    expect(row.includes(`<a class="upgrade" href="/host/events/${id}/upgrade" aria-label="Upgrade Party">Upgrade</a>`)).toBe(canUpgrade);
    expect(row.includes('class="upgrade"')).toBe(canUpgrade);
  });

  it("never uses another host's photos as a thumbnail", async () => {
    const cookie = await hostCookie("mine@example.com");
    const other = await addEvent("theirs@example.com", "Theirs", "2026-01-01", "d".repeat(32));
    await addPhoto(other, "55555555-5555-5555-5555-555555555555", 1000);
    await addEvent("mine@example.com", "Mine", "2026-01-01", "e".repeat(32));

    const html = await page(cookie);
    expect(html).not.toContain("55555555-5555-5555-5555-555555555555");
    expect(html).not.toContain("d".repeat(32));
  });

  it("opens a live event's gallery from its card, and an expired event's host page", async () => {
    const email = "copy@example.com";
    const cookie = await hostCookie(email);
    const liveId = await addEvent(email, "Live", "2099-01-01", "f".repeat(32));
    const expiredId = await addEvent(email, "Gone", "2099-01-02", "9".repeat(32));
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, expiredId).run();

    const html = await page(cookie);
    expect(html).toContain(`<a class="row" href="/e/${"f".repeat(32)}">`);
    expect(html).toContain(`<a class="row" href="/host/events/${expiredId}">`);
    expect(html).toContain(`<a class="manage" href="/host/events/${liveId}" aria-label="Manage Live"><svg `);
    expect(html).toContain(`<a class="manage" href="/host/events/${expiredId}" aria-label="Manage Gone">`);
    expect(rowFor(html, "Gone")).not.toMatch(/class="(plan|upgrade)"/);
    expect(html).not.toContain("9".repeat(32));
  });

  it("groups events into Upcoming (soonest first) and Past (newest first)", async () => {
    const email = "groups@example.com";
    const cookie = await hostCookie(email);
    await addEvent(email, "Far", "2099-12-01", "1".repeat(32));
    await addEvent(email, "Near", "2098-01-01", "2".repeat(32));
    await addEvent(email, "Old", "2020-01-01", "3".repeat(32));
    await addEvent(email, "Recent", "2024-01-01", "4".repeat(32));

    const html = await page(cookie);
    const at = (text: string) => html.indexOf(text);
    expect(at('aria-label="Upcoming"')).toBeLessThan(at("<strong>Near</strong>"));
    expect(at("<strong>Near</strong>")).toBeLessThan(at("<strong>Far</strong>"));
    expect(at("<strong>Far</strong>")).toBeLessThan(at('aria-label="Past"'));
    expect(at('aria-label="Past"')).toBeLessThan(at("<strong>Recent</strong>"));
    expect(at("<strong>Recent</strong>")).toBeLessThan(at("<strong>Old</strong>"));
  });

  it("shows a pill with the count of photos waiting for approval, only when some are", async () => {
    const email = "waiting@example.com";
    const cookie = await hostCookie(email);
    const busy = await addEvent(email, "Busy", "2030-01-01", "pill-busy-token");
    await addEvent(email, "Quiet", "2030-01-02", "pill-quiet-token");
    for (const id of ["w1", "w2", "w3"]) {
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, 'Ann', 'image/jpeg', 1, 0)").bind(id, busy).run();
    }
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('ok1', ?, 'Ann', 'image/jpeg', 1)").bind(busy).run();
    const html = await page(cookie);
    expect(rowFor(html, "Busy")).toContain('<small class="waiting">3 waiting</small>');
    expect(rowFor(html, "Quiet")).not.toContain("waiting");
  });

  it("uses one section label class on the event list and the host event page", async () => {
    const cookie = await hostCookie("labels@example.com");
    const id = await addEvent("labels@example.com", "Labels", "2030-01-01", "labels-token");
    const list = await (await exports.default.fetch(`${ORIGIN}/host`, { headers: { cookie } })).text();
    const pageAt = async (path: string) => (await exports.default.fetch(`${ORIGIN}/host/events/${id}${path}`, { headers: { cookie } })).text();
    const pages = { share: await pageAt(""), guestPage: await pageAt("/guest-page"), settings: await pageAt("/settings"), stats: await pageAt("/stats") };
    const page = pages.share;
    expect(list).toContain('<h2 class="section-label">');
    const labels: [string, keyof typeof pages][] = [["Share with guests", "share"], ["Look", "guestPage"], ["Settings", "settings"], ["Danger", "settings"], ["Stats", "stats"]];
    for (const [title, where] of labels) {
      expect(pages[where]).toContain(`<h2 class="section-label">${title}</h2>`);
    }
    expect(await stylesheetFor(page)).toContain(".section-label, dialog.sheet h2.section-label { margin: 0 0 var(--space-sm); color: var(--muted); font: 600 13px/1.25 var(--font); letter-spacing: normal; text-transform: none; }");
  });
});
