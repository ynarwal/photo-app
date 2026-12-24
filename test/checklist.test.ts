import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const EMAIL = "checklist@example.com";
const COOKIE = "session=s-checklist";

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function makeEvent(token: string, date: string) {
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash("s-checklist"), EMAIL, Date.now() + 3600_000)
    .run();
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Check', ?, ?, ?) RETURNING id")
    .bind(EMAIL, date, token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

async function page(id: number): Promise<string> {
  return (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: COOKIE } })).text();
}

async function tick(id: number, item: string, done: string) {
  const body = new URLSearchParams({ item, done });
  return exports.default.fetch(`${ORIGIN}/host/events/${id}/checklist`, { method: "POST", headers: { cookie: COOKIE }, body, redirect: "manual" });
}

describe("before-the-day checklist", () => {
  it("shows on a future event, ticks from real data and by hand", async () => {
    const id = await makeEvent("c1".repeat(16), "2099-01-01");
    let html = await page(id);
    expect(html).toContain('id="checklist"');
    expect(html).toContain('data-item="note" data-done="0"><button type="button" data-sheet="welcome-sheet">');

    await env.DB.prepare("UPDATE events SET welcome_note = 'Hi' WHERE id = ?").bind(id).run();
    html = await page(id);
    expect(html).toContain('data-item="note" data-done="1">');
    expect(html).not.toContain('data-done="1"><button type="button" data-sheet="welcome-sheet">');

    expect((await tick(id, "kit", "1")).status).toBe(303);
    html = await page(id);
    expect(html).toContain('data-item="kit" data-done="1"');
    await tick(id, "kit", "0");
    expect(await page(id)).toContain('data-item="kit" data-done="0"');
  });

  it("says in words that an item that ticks itself is done", async () => {
    const id = await makeEvent("c7".repeat(16), "2099-01-01");
    const noteRow = async () => (await page(id)).match(/<div class="check-row" data-item="note"[\s\S]*?<\/div>/)?.[0];
    expect(await noteRow()).not.toContain("Done");
    await env.DB.prepare("UPDATE events SET welcome_note = 'Hi' WHERE id = ?").bind(id).run();
    expect(await noteRow()).toContain('<span class="visually-hidden">Done</span>');
  });

  it("opens the place to do each task from its words, and ticks it only from the round check", async () => {
    const token = "ce".repeat(16);
    const id = await makeEvent(token, "2099-01-01");
    await env.DB.prepare("UPDATE events SET plan = 'guests_25' WHERE id = ?").bind(id).run();
    const html = await page(id);
    const row = (item: string) => html.slice(html.indexOf(`data-item="${item}"`)).split('class="check-row"')[0]!;
    expect(row("kit")).toContain(`<a href="/host/events/${id}/cards"><span class="title">Print the kit</span>`);
    expect(row("invite")).toContain('<button type="button" data-sheet="messages-sheet"><span class="title">Send the invite message</span>');
    expect(row("slideshow")).toContain('<button type="button" data-sheet="slideshow-sheet">');
    expect(row("upload")).toContain(`<a href="/e/${token}">`);
    for (const item of ["kit", "invite", "slideshow"]) expect(row(item)).toMatch(/<button type="submit" class="mark" aria-pressed="false" aria-label="[^"]+, done">/);
    for (const sheet of ["messages-sheet", "slideshow-sheet"]) expect(html).toContain(`<dialog id="${sheet}"`);
  });

  it("says which items tick themselves, until they do", async () => {
    const id = await makeEvent("c5".repeat(16), "2099-01-01");
    let html = await page(id);
    expect(html).toContain("Ticks itself once you save one");
    expect(html).toContain("Ticks itself when the first photo arrives");

    await env.DB.prepare("UPDATE events SET welcome_note = 'Hi' WHERE id = ?").bind(id).run();
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, created_at, approved, content_type) VALUES ('c5c5c5c5-0000-0000-0000-000000000001', ?, 'G', ?, 1, 'image/jpeg')").bind(id, Date.now()).run();
    html = await page(id);
    expect(html).toContain('id="checklist"');
    expect(html).not.toContain("Ticks itself");
  });

  it("rejects items that tick from data", async () => {
    const id = await makeEvent("c2".repeat(16), "2099-01-01");
    expect((await tick(id, "note", "1")).status).toBe(400);
  });

  it("hides after the event date", async () => {
    const id = await makeEvent("c3".repeat(16), "2020-01-01");
    expect(await page(id)).not.toContain('id="checklist"');
  });

  it("hides when everything is done", async () => {
    const id = await makeEvent("c4".repeat(16), "2099-01-01");
    await env.DB.prepare("UPDATE events SET welcome_note = 'Hi', checklist_done = 'kit,invite,slideshow' WHERE id = ?").bind(id).run();
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, created_at, approved, content_type) VALUES ('c4c4c4c4-0000-0000-0000-000000000001', ?, 'G', ?, 1, 'image/jpeg')").bind(id, Date.now()).run();
    expect(await page(id)).not.toContain('id="checklist"');
  });
});

it("keeps the other ticks when one is added or taken away", async () => {
  const id = await makeEvent("c8".repeat(16), "2099-01-01");
  const ticked = async () => (await env.DB.prepare("SELECT checklist_done FROM events WHERE id = ?").bind(id).first<string>("checklist_done"))!.split(",").filter(Boolean).sort();
  for (const item of ["kit", "invite", "slideshow"]) await tick(id, item, "1");
  await tick(id, "kit", "1");
  expect(await ticked()).toEqual(["invite", "kit", "slideshow"]);
  await tick(id, "invite", "0");
  expect(await ticked()).toEqual(["kit", "slideshow"]);
});
