import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { readyMessages, type MessageEvent } from "../src/features/messages/views";

const ORIGIN = "https://example.com";
const LINK = `http://localhost:8787/e/${"ab".repeat(16)}`;
const TEXT_MAX = 200;
const OPEN: MessageEvent = { name: "Anna & Ben's wedding", eventDate: "2026-06-13", endDate: null, link: LINK, justMe: false, passwordNeeded: false, inviteOnly: false };

function texts(event: MessageEvent) {
  return Object.fromEntries(readyMessages(event).map((m) => [m.key, m.text]));
}

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

describe("ready-made messages", () => {
  it("fills the invite and reminder with the event name, date and link, and keeps each short", () => {
    const m = texts(OPEN);
    expect(m.invite).toBe(`You’re invited to share photos from Anna & Ben's wedding on Saturday 13 June! Add yours here, no app needed: ${LINK}`);
    expect(m.reminder).toContain("Anna & Ben's wedding");
    expect(m.reminder).toContain(LINK);
    expect(m["last-call"]).toContain("Scan the QR code on your table");
    expect(m["last-call"]).toContain(LINK);
    expect(texts({ ...OPEN, justMe: true })["last-call"]).toContain(LINK);
    expect(m["thank-you"]).toBe(`Thank you for celebrating with us! See and download every photo from Anna & Ben's wedding here: ${LINK}`);
    for (const event of [OPEN, { ...OPEN, passwordNeeded: true }, { ...OPEN, inviteOnly: true }, { ...OPEN, inviteOnly: true, passwordNeeded: true }, { ...OPEN, justMe: true }]) {
      for (const text of Object.values(texts(event))) expect(text.length).toBeLessThanOrEqual(TEXT_MAX);
    }
  });

  it("gives the first and last day of an event that runs for several days", () => {
    const wedding = { ...OPEN, eventDate: "2031-06-13", endDate: "2031-06-15" };
    expect(texts(wedding).invite).toBe(`You’re invited to share photos from Anna & Ben's wedding, 13 to 15 Jun 2031! Add yours here, no app needed: ${LINK}`);
    for (const event of [wedding, { ...wedding, passwordNeeded: true }, { ...wedding, inviteOnly: true, passwordNeeded: true }, { ...wedding, justMe: true, passwordNeeded: true }]) {
      expect(texts(event).invite!.length).toBeLessThanOrEqual(TEXT_MAX);
    }
  });

  it("says a password is needed without giving one", () => {
    const m = texts({ ...OPEN, passwordNeeded: true });
    expect(m.invite).toMatch(/Ask me for the password too\.$/);
    expect(m.reminder).toMatch(/Ask me for the password too\.$/);
    expect(m["last-call"]).toMatch(/Ask us for the password\.$/);
    expect(texts(OPEN).invite).not.toContain("password");
  });

  it("still asks invite-only guests for the password, since their link doesn’t skip it", () => {
    const m = texts({ ...OPEN, inviteOnly: true, passwordNeeded: true });
    expect(m.invite).toMatch(/Ask me for the password too\.$/);
    expect(m.reminder).toMatch(/Ask me for the password too\.$/);
    expect(m["last-call"]).toMatch(/Ask us for the password\.$/);
    expect(Object.values(texts({ ...OPEN, inviteOnly: true })).join(" ")).not.toContain("password");
  });

  it("points invite-only guests at their emailed link instead of the shared one", () => {
    for (const text of Object.values(texts({ ...OPEN, inviteOnly: true }))) {
      expect(text).not.toContain(LINK);
      expect(text).toMatch(/email/);
    }
  });

  it("asks Just me guests to see the photos rather than add them", () => {
    const m = texts({ ...OPEN, justMe: true });
    expect(m.invite).toBe(`I’ll be sharing photos from Anna & Ben's wedding on Saturday 13 June. See them here, no app needed: ${LINK}`);
    expect(Object.values(m).join(" ")).not.toMatch(/add your/i);
  });

  it("puts the three messages in a sheet on the host page, escaped", async () => {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash("tok-messages"), "messages@example.com", Date.now() + 3600_000)
      .run();
    const token = "d4".repeat(16);
    const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
      .bind("messages@example.com", "<b>Ben</b>", "2026-06-13", token, Date.now())
      .first<{ id: number }>();
    const res = await exports.default.fetch(`${ORIGIN}/host/events/${row!.id}`, { headers: { cookie: "session=tok-messages" } });
    const text = await res.text();
    expect(text).toContain('id="messages"');
    expect(text).toContain('<dialog id="messages-sheet"');
    expect(text).toContain(`share photos from &#60;b&#62;Ben&#60;/b&#62; on Saturday 13 June! Add yours here, no app needed: http://localhost:8787/e/${token}`);
    expect(text).not.toContain("<b>Ben</b>");
    for (const noun of ["invite", "reminder", "last call"]) {
      expect(text).toContain(`Copy<span class="vh"> ${noun}</span>`);
      expect(text).toContain(`Share<span class="vh"> ${noun}</span>`);
    }
  });

  it("puts the messages button, sheet and styles on the page the upgrade link opens too", async () => {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash("tok-messages-upgrade"), "messages-upgrade@example.com", Date.now() + 3600_000)
      .run();
    const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
      .bind("messages-upgrade@example.com", "Upgrade party", "2026-06-13", "d5".repeat(16), Date.now())
      .first<{ id: number }>();
    for (const path of [`/host/events/${row!.id}`, `/host/events/${row!.id}/upgrade`]) {
      const res = await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie: "session=tok-messages-upgrade" } });
      const text = await res.text();
      expect(text, path).toContain('<button type="button" class="secondary action" id="messages">');
      expect(text, path).toContain('<dialog id="messages-sheet"');
      expect(text, path).toContain("#messages-sheet .msg-scroll { max-height: 70vh; overflow-y: auto; }");
    }
  });
});
