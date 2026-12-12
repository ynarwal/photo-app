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

async function page(id: number): Promise<string> {
  return (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: COOKIE } })).text();
}

// The text of the row button that opens the given sheet, with markup removed.
function rowText(body: string, sheet: string): string | null {
  const match = body.match(new RegExp(`<button [^>]*data-sheet="${sheet}"[^>]*>(.*?)</button>`, "s"));
  return match ? match[1]!.replace(/<svg.*?<\/svg>/gs, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : null;
}

describe("host settings rows", () => {
  it("shows each setting's current value on its row", async () => {
    const id = await makeEvent("a1".repeat(16));
    let body = await page(id);
    expect(rowText(body, "join-sheet")).toBe("Who can join Link");
    expect(rowText(body, "reveal-sheet")).toBe("When guests see photos Right away");
    expect(rowText(body, "approval-sheet")).toBe("Approve photos first Off");
    expect(rowText(body, "faces-sheet")).toBe("Let guests find photos they're in Off");
    expect(rowText(body, "just-me-sheet")).toBe("Just me Off");

    await env.DB.prepare("UPDATE events SET approval_required = 1, faces_enabled = 1, reveal_mode = 'never' WHERE id = ?").bind(id).run();
    body = await page(id);
    expect(rowText(body, "approval-sheet")).toBe("Approve photos first On");
    expect(rowText(body, "faces-sheet")).toBe("Let guests find photos they're in On");
    expect(rowText(body, "reveal-sheet")).toBe("When guests see photos Only me");
  });

  it("shows how guests join and a reveal time", async () => {
    const id = await makeEvent("a2".repeat(16), "password_hash = 'x'");
    expect(rowText(await page(id), "join-sheet")).toBe("Who can join Password");
    await env.DB.prepare("UPDATE events SET invite_only = 1 WHERE id = ?").bind(id).run();
    expect(rowText(await page(id), "join-sheet")).toBe("Who can join Invite-only");
    await env.DB.prepare("UPDATE events SET reveal_mode = 'at', reveal_at = ? WHERE id = ?").bind(Date.UTC(2027, 0, 2, 19, 0), id).run();
    expect(rowText(await page(id), "reveal-sheet")).toContain("2027-01-02 at 19:00 UTC");
  });

  it("drops the approval and face rows for a Just me event", async () => {
    const id = await makeEvent("a3".repeat(16), "just_me = 1");
    const body = await page(id);
    expect(rowText(body, "just-me-sheet")).toBe("Just me On");
    expect(rowText(body, "approval-sheet")).toBeNull();
    expect(rowText(body, "faces-sheet")).toBeNull();
  });

  it("keeps every help paragraph inside a sheet", async () => {
    const id = await makeEvent("a4".repeat(16));
    const body = await page(id);
    const section = body.slice(body.indexOf('<section class="event">'), body.indexOf("</section>"));
    const rows = section.slice(section.indexOf('id="settings-card"'), section.indexOf('id="settings-sheets"'));
    expect(rows).not.toContain('class="note"');
    expect(body.indexOf("Guests need the link and the password")).toBeGreaterThan(body.indexOf('<dialog id="join-sheet"'));
    expect(body.indexOf("Only you can add photos")).toBeGreaterThan(body.indexOf('<dialog id="just-me-sheet"'));
  });
});
