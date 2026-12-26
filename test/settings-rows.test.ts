import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const EMAIL = "rows@example.com";
const COOKIE = "session=s-rows";

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function makeEvent(token: string, columns = "") {
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash("s-rows"), EMAIL, Date.now() + 3600_000)
    .run();
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Rows', '2026-06-01', ?, ?) RETURNING id")
    .bind(EMAIL, token, Date.now())
    .first<{ id: number }>();
  if (columns) await env.DB.prepare(`UPDATE events SET ${columns} WHERE id = ?`).bind(row!.id).run();
  return row!.id;
}

async function page(id: number, path = ""): Promise<string> {
  return (await exports.default.fetch(`${ORIGIN}/host/events/${id}${path}`, { headers: { cookie: COOKIE } })).text();
}

// The title and value of the row button that opens the given sheet, with markup and the description removed.
function rowText(body: string, sheet: string): string | null {
  const match = body.match(new RegExp(`<button [^>]*data-sheet="${sheet}"[^>]*>(.*?)</button>`, "s"));
  return match ? match[1]!.replace(/<svg.*?<\/svg>/gs, "").replace(/<span class="hint">.*?<\/span>/gs, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : null;
}

describe("host settings rows", () => {
  it("puts a Show button in the password field", async () => {
    const body = await page(await makeEvent("a0".repeat(16)), "/settings");
    const field = body.match(/<div class="password-field">.*?<\/div>/s)?.[0] ?? "";
    expect(field).toMatch(/<input type="password" name="password"/);
    expect(field).toMatch(/class="show-password"[^>]*>Show<span> password<\/span><\/button>/);
  });

  it("shows each setting’s current value on its row", async () => {
    const id = await makeEvent("a1".repeat(16));
    let body = await page(id, "/settings");
    expect(rowText(body, "join-sheet")).toBe("Who can join Link");
    expect(rowText(body, "reveal-sheet")).toBe("When guests see photos Right away");
    expect(rowText(body, "approval-sheet")).toBe("Approve photos first Off");
    expect(rowText(body, "faces-sheet")).toBe("Let guests find photos they’re in Off");
    expect(rowText(body, "just-me-sheet")).toBe("Just me Off");

    await env.DB.prepare("UPDATE events SET approval_required = 1, faces_enabled = 1, reveal_mode = 'never' WHERE id = ?").bind(id).run();
    body = await page(id, "/settings");
    expect(rowText(body, "approval-sheet")).toBe("Approve photos first On");
    expect(rowText(body, "faces-sheet")).toBe("Let guests find photos they’re in On");
    expect(rowText(body, "reveal-sheet")).toBe("When guests see photos Only me");
  });

  it("shows how guests join and a reveal time", async () => {
    const id = await makeEvent("a2".repeat(16), "password_hash = 'x'");
    expect(rowText(await page(id, "/settings"), "join-sheet")).toBe("Who can join Password");
    await env.DB.prepare("UPDATE events SET invite_only = 1 WHERE id = ?").bind(id).run();
    expect(rowText(await page(id, "/settings"), "join-sheet")).toBe("Who can join Invite-only");
    await env.DB.prepare("UPDATE events SET reveal_mode = 'at', reveal_at = ? WHERE id = ?").bind(Date.UTC(2027, 0, 2, 19, 0), id).run();
    expect(rowText(await page(id, "/settings"), "reveal-sheet")).toContain("2027-01-02 at 19:00 UTC");
  });

  it("drops the approval and face rows for a Just me event", async () => {
    const id = await makeEvent("a3".repeat(16), "just_me = 1");
    const body = await page(id, "/settings");
    expect(rowText(body, "just-me-sheet")).toBe("Just me On");
    expect(rowText(body, "approval-sheet")).toBeNull();
    expect(rowText(body, "faces-sheet")).toBeNull();
  });

  it("keeps every help paragraph inside a sheet", async () => {
    const id = await makeEvent("a4".repeat(16));
    const pages = { share: await page(id), guestPage: await page(id, "/guest-page"), settings: await page(id, "/settings") };
    const body = pages.settings;
    const groups: [string, string][] = [["guest-card", pages.guestPage], ["settings-card", pages.settings], ["danger-card", pages.settings]];
    for (const [group, html] of groups) {
      const start = html.indexOf(`id="${group}"`);
      expect(start, group).toBeGreaterThan(0);
      expect(html.slice(start, html.indexOf("</div>", start)), group).not.toContain('class="note"');
    }
    for (const [name, html] of Object.entries(pages)) {
      const outsideSheets = html.slice(html.indexOf('<section class="event">'), html.indexOf('<div id="settings-sheets">'));
      expect(outsideSheets, name).not.toContain('class="note"');
    }
    const after = (text: string, sheet: string) => expect(body.indexOf(text), text).toBeGreaterThan(body.indexOf(`<dialog id="${sheet}"`));
    after("Guests need the link and the password", "join-sheet");
    after("Only you can add photos", "just-me-sheet");
    after("Guests see it at the top of the event page", "welcome-sheet");
    after("Prompts guests see at the top of the event page", "challenges-sheet");
    after("You can only do this once.", "extend-sheet");
    after("Printed QR codes and shared links will stop working", "revoke-sheet");
  });

  it("puts only the welcome note and challenges under Look, Extend under Settings and Revoke under Danger", async () => {
    const id = await makeEvent("a5".repeat(16));
    let guestPage = await page(id, "/guest-page");
    let settings = await page(id, "/settings");
    const stats = await page(id, "/stats");
    expect(guestPage.match(/<button [^>]*class="[^"]*setting-row/g)).toHaveLength(2);
    expect(rowText(guestPage, "welcome-sheet")).toBe("Welcome note None");
    expect(rowText(guestPage, "challenges-sheet")).toBe("Photo challenges None");
    expect(rowText(settings, "extend-sheet")).toBe("Extend by 30 days Once");
    expect(rowText(settings, "revoke-sheet")).toBe("Revoke link");
    const guestPageItems = [">Look</h2>", 'data-sheet="welcome-sheet"', 'data-sheet="challenges-sheet"'];
    const settingsItems = [">Settings</h2>", 'data-sheet="extend-sheet"', 'data-sheet="join-sheet"', "<h2 class=\"section-label\">Danger</h2>", 'data-sheet="revoke-sheet"'];
    const statsLabel = "<h2 class=\"section-label\">Stats</h2>";
    for (const [html, items] of [[guestPage, guestPageItems], [settings, settingsItems]] as const) {
      const order = items.map((t) => html.indexOf(t));
      expect(order.every((i) => i > 0)).toBe(true);
      expect(order).toEqual([...order].sort((a, b) => a - b));
    }
    for (const item of guestPageItems) expect(settings, item).not.toContain(item);
    for (const item of settingsItems) expect(guestPage, item).not.toContain(item);
    expect(stats).toContain(statsLabel);
    for (const html of [guestPage, settings]) expect(html).not.toContain(statsLabel);

    await env.DB.prepare("UPDATE events SET welcome_note = 'Hi', extended = 1 WHERE id = ?").bind(id).run();
    await env.DB.prepare("INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (?, 'The cake', ?, 1), (?, 'A toast', ?, 2)").bind(id, Date.now(), id, Date.now()).run();
    guestPage = await page(id, "/guest-page");
    settings = await page(id, "/settings");
    expect(rowText(guestPage, "welcome-sheet")).toBe("Welcome note Added");
    expect(rowText(guestPage, "challenges-sheet")).toBe("Photo challenges 2");
    expect(rowText(settings, "extend-sheet")).toBeNull();
  });

  it("drops the challenges row and sheet for a Just me event", async () => {
    const id = await makeEvent("a6".repeat(16), "just_me = 1");
    const body = await page(id, "/guest-page");
    expect(rowText(body, "challenges-sheet")).toBeNull();
    expect(body).not.toContain('id="challenges-sheet"');
  });
});
