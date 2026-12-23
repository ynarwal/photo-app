import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "../src/core/host-session";
import { readSendAnswer } from "../src/features/host-event-page/client/_email-zip";

const ORIGIN = "https://example.com";
const HOST = "zip-host@example.com";
const MEMBER = "zip-member@example.com";
const TOKEN = "a7".repeat(16);
const COMPANY_TOKEN = "a8".repeat(16);
const cookieOf = (email: string) => `session=session-of-${email}`;

const ids: Record<string, number> = {};

async function addEvent(token: string, siteId: number | null) {
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, site_id) VALUES (?, 'Zip party', '2026-06-01', ?, ?, ?) RETURNING id")
    .bind(HOST, token, Date.now(), siteId)
    .first<{ id: number }>();
  ids[token] = event!.id;
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', 1)").bind(crypto.randomUUID(), event!.id).run();
}

async function downloadPanel(token: string, cookie: string, query = ""): Promise<string> {
  const html = await (await exports.default.fetch(`${ORIGIN}/e/${token}${query}`, { headers: { cookie: `guest_name=Ann; ${cookie}` } })).text();
  const panel = /<dialog id="download-sheet"[\s\S]*?<\/dialog>/.exec(html)?.[0];
  if (panel === undefined) throw new Error("The event page has no download panel");
  expect(html.includes("/assets/email-zip."), "the panel's script").toBe(panel.includes("Email me a zip link"));
  return panel;
}

beforeAll(async () => {
  for (const email of [HOST, MEMBER, "stranger@example.com"]) {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken(`session-of-${email}`), email, Date.now() + 3600_000).run();
  }
  const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Acme', 1) RETURNING id").first<{ id: number }>();
  await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 1)").bind(site!.id, MEMBER).run();
  await addEvent(TOKEN, null);
  await addEvent(COMPANY_TOKEN, site!.id);
});

describe("Email me a zip link in the event page's download panel", () => {
  it("is there for the host, after the download itself", async () => {
    const panel = await downloadPanel(TOKEN, cookieOf(HOST));
    expect(panel).toMatch(new RegExp(`<form method="post" action="/host/events/${ids[TOKEN]}/download-link"[^>]*><button type="submit" class="secondary">Email me a zip link</button>`));
    expect(panel.indexOf("Email me a zip link")).toBeGreaterThan(panel.indexOf('id="download-start"'));
    expect(panel).toContain('role="status"></p>');
  });

  it("is there for a member of the company whose event it is", async () => {
    expect(await downloadPanel(COMPANY_TOKEN, cookieOf(MEMBER))).toContain(`/host/events/${ids[COMPANY_TOKEN]}/download-link`);
  });

  it("is never there for a guest, another host or the guest preview", async () => {
    for (const panel of [await downloadPanel(TOKEN, ""), await downloadPanel(TOKEN, cookieOf("stranger@example.com")), await downloadPanel(TOKEN, cookieOf(HOST), "?preview=1")]) {
      expect(panel).toContain('id="download-start"');
      expect(panel).not.toContain("zip link");
      expect(panel).not.toContain("/host/events/");
    }
  });

  it("is refused when a guest or another host posts it anyway, and no link is made", async () => {
    for (const cookie of ["guest_name=Ann", cookieOf("stranger@example.com")]) {
      const response = await exports.default.fetch(`${ORIGIN}/host/events/${ids[TOKEN]}/download-link`, { method: "POST", headers: { cookie }, redirect: "manual" });
      expect(response.headers.get("location") ?? "").not.toContain("/host/events/");
      expect([302, 404]).toContain(response.status);
    }
    expect(await env.DB.prepare("SELECT download_token FROM events WHERE id = ?").bind(ids[TOKEN]!).first("download_token")).toBeNull();
  });

  it("has left the Share page, which has no card for downloading photos either", async () => {
    const share = await (await exports.default.fetch(`${ORIGIN}/host/events/${ids[TOKEN]}`, { headers: { cookie: cookieOf(HOST) } })).text();
    expect(share).toContain("Share with guests");
    for (const gone of ["Email me a zip link", "Download all photos", "Your photos", "photos.zip"]) expect(share).not.toContain(gone);
  });
});

describe("what the panel says after asking for the link", () => {
  const page = { path: "/host/events/7", status: 200, contentType: "text/html; charset=utf-8", body: "<!doctype html>" };

  it("says it was sent once the server has sent it", () => {
    expect(readSendAnswer(page)).toEqual({ isSent: true, message: "Link sent to your email." });
  });

  it("gives the server's reason when the email service turned it down", () => {
    const refused = { path: "/host/events/7/download-link", status: 502, contentType: "text/plain", body: "We couldn’t send the email. Please try again." };
    expect(readSendAnswer(refused)).toEqual({ isSent: false, message: refused.body });
    expect(readSendAnswer({ ...refused, body: "Too many emails today." })).toEqual({ isSent: false, message: "Too many emails today." });
  });

  it("never calls a sign-in page, a missing event or a broken page sent", () => {
    expect(readSendAnswer({ ...page, path: "/login" })).toEqual({ isSent: false, message: "You’re signed out. Sign in again to get the link." });
    const plain = { isSent: false, message: "We couldn’t send the email. Please try again." };
    for (const status of [404, 500]) expect(readSendAnswer({ ...page, path: "/host/events/7/download-link", status })).toEqual(plain);
    expect(readSendAnswer({ ...page, status: 502, contentType: "text/plain", body: "x".repeat(300) })).toEqual(plain);
    expect(readSendAnswer({ ...page, status: 502, contentType: "text/plain", body: "" })).toEqual(plain);
  });

  it("says to check the signal when no answer came", () => {
    expect(readSendAnswer(null)).toEqual({ isSent: false, message: "We couldn’t send the email. Check your signal and try again." });
  });
});
