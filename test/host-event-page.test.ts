import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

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

const page = (id: number | string, cookie?: string) =>
  exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: cookie ? { cookie } : {}, redirect: "manual" });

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
    expect(body).toContain(`href="/e/${row!.share_token}">Open event`);
    expect(body).toContain(`https://photos.ynarwal.com/e/${row!.share_token}`);
    expect(body).toContain("Copy link");
    expect(body).toContain("<svg");
    expect(body).toContain("Extend by 90 days");
    expect(body).toContain("Revoke link");
  });

  it("groups the page into Share, Settings and Event cards with one primary button", async () => {
    const cookie = await signIn("page-cards@example.com", "tok-page-cards");
    const row = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Cards', '2026-06-01', ?, ?) RETURNING id",
    )
      .bind("page-cards@example.com", "c".repeat(32), Date.now())
      .first<{ id: number }>();
    const body = await (await page(row!.id, cookie)).text();
    const at = ["Share with guests", "Open event", "0 guests", "Guest page", "Settings", "Extend by 90 days", "You can only do this once.", "Stats", "Danger zone", "Revoke link", "Old link and QR code stop working. Photos stay."].map(
      (text) => body.indexOf(text, body.indexOf("<h2>Share with guests")),
    );
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(body.match(/<h2>/g)).toHaveLength(5);
    expect(body.match(/class="pill"/g)).toHaveLength(1);
    const buttons = body.match(/<button [^>]*>/g)!;
    expect(buttons.filter((b) => !/class="(secondary|copy|share|danger)[ "]/.test(b))).toEqual([]);
  });

  it("says when Extend would move the expiry to and that it works once, and labels the chart", async () => {
    const cookie = await signIn("page-extend@example.com", "tok-page-extend");
    const created = Date.UTC(2026, 0, 1);
    const row = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, 'Extend', '2026-06-01', ?, ?, ?) RETURNING id",
    )
      .bind("page-extend@example.com", "f".repeat(32), created, Date.UTC(2026, 3, 1))
      .first<{ id: number }>();
    const body = await (await page(row!.id, cookie)).text();
    expect(body).toMatch(/Moves the expiry to Tue 30 Jun\. You can only do this once\./);
    expect(body).toContain("<span>12:00</span>");
    expect(body).toContain('data-label="00:00 UTC: 0 photos"');
    expect(body).not.toContain("Photos I'm in");
    expect(body).not.toContain("wait in To review");
  });

  it("shows Revoke link as an outlined button, not plain text", async () => {
    const cookie = await signIn("page-revoke@example.com", "tok-page-revoke");
    const row = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Revoke', '2026-06-01', ?, ?) RETURNING id",
    )
      .bind("page-revoke@example.com", "d".repeat(32), Date.now())
      .first<{ id: number }>();
    const body = await (await page(row!.id, cookie)).text();
    expect(body).toContain('<button type="submit" class="danger">Revoke link</button>');
    expect(body).toContain('<dialog id="revoke-sheet" class="sheet"');
    expect(body).toContain('<button type="button" id="revoke-confirm" class="danger">');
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
