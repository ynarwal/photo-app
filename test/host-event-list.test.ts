import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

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

function rowFor(html: string, name: string) {
  return html.split('<a class="row"').find((chunk) => chunk.includes(`<strong>${name}</strong>`)) ?? "";
}

describe("host event list", () => {
  it("styles the New event button as a pill", async () => {
    const html = await page(await hostCookie("pill@example.com"));
    expect(html).toMatch(/body\.host a\.new-event \{[^}]*border-radius: var\(--radius-pill\)/);
  });

  it("shows the cover, else the newest photo, else a letter on the wrapper colour", async () => {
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
    expect(empty).toContain("background: #6d2f7a");
    expect(empty).toContain(">E<");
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

  it("gives live events a copy-link button and expired events none", async () => {
    const email = "copy@example.com";
    const cookie = await hostCookie(email);
    await addEvent(email, "Live", "2099-01-01", "f".repeat(32));
    const expiredId = await addEvent(email, "Gone", "2099-01-02", "9".repeat(32));
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, expiredId).run();

    const html = await page(cookie);
    expect(html).toContain(`class="copy-row" data-link="https://photos.ynarwal.com/e/${"f".repeat(32)}"`);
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
    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie } })).text();
    expect(list).toContain('<h2 class="section-label">');
    for (const title of ["Share with guests", "Guest page", "Settings", "Danger", "Stats"]) {
      expect(page).toContain(`<h2 class="section-label">${title}</h2>`);
    }
    expect(page).toContain("font: 700 0.8125rem/1.2 var(--font-wrapper)");
  });
});
