import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashToken } from "../src/core/host-session";
import { parseGuestList, pasteMessage } from "../src/features/invites/guest-list";
import { HOST_EMAILS_PER_HOUR } from "../src/features/invites/queries";
import { readSaveAnswer } from "../src/features/host-event-page/client/_save-answer";

const ORIGIN = "https://example.com";
const HOST = "paste-host@example.com";
const COOKIE = "session=paste-session";

async function makeEvent(plan = "guests_100"): Promise<number> {
  const token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, invite_only, plan) VALUES (?, 'Pasted party', '2026-06-01', ?, ?, 1, ?) RETURNING id")
    .bind(HOST, token, Date.now(), plan)
    .first<{ id: number }>();
  return row!.id;
}

function invite(eventId: number, email: string) {
  return env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, ?, ?, ?)").bind(eventId, email, crypto.randomUUID().replaceAll("-", ""), Date.now());
}

const addInvites = (eventId: number, email: string) =>
  exports.default.fetch(`${ORIGIN}/host/events/${eventId}/invites`, { method: "POST", headers: { cookie: COOKIE }, body: new URLSearchParams({ email }), redirect: "manual" });

async function invited(eventId: number): Promise<{ email: string; token: string }[]> {
  const rows = await env.DB.prepare("SELECT email, token FROM invites WHERE event_id = ? ORDER BY email").bind(eventId).all<{ email: string; token: string }>();
  return rows.results;
}

const said = (res: Response) => new URL(res.headers.get("location")!, ORIGIN).searchParams.get("said");

type Mail = { to: string; text: string };
const mailSpy = (status = 200) => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status }));

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM invite_sends"),
    env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken("paste-session"), HOST, Date.now() + 3600_000),
  ]);
});
afterEach(() => vi.restoreAllMocks());

describe("reading a pasted guest list", () => {
  it("splits on commas, semicolons, spaces and new lines, and keeps each address once", () => {
    const list = parseGuestList("ann@example.com, bo@example.com;cy@example.com\r\ndi@example.com\tEd@Example.com  ANN@example.com\n\n");
    expect(list).toEqual({ addresses: ["ann@example.com", "bo@example.com", "cy@example.com", "di@example.com", "ed@example.com"], skipped: [] });
  });

  it("takes the address out of a contact written as a name and an address", () => {
    expect(parseGuestList('"Ann Lee" <ann@example.com>, Bo Park <bo@example.com>').addresses).toEqual(["ann@example.com", "bo@example.com"]);
  });

  it("skips entries that aren't email addresses", () => {
    expect(parseGuestList("ann@example.com, jo@example; Bo\nn/a")).toEqual({ addresses: ["ann@example.com"], skipped: ["jo@example", "bo", "n/a"] });
  });

  it("tells the host how many were invited and names the rest, a few at a time", () => {
    const message = pasteMessage({ invited: 1, alreadyInvited: ["old@example.com"], skipped: ["a", "b", "c", "d", "e"], listFull: [], notEmailed: [] });
    expect(message).toBe("Invited 1 guest. Already invited: old@example.com. Skipped, not email addresses: a, b, c and 2 more.");
  });
});

describe("pasting a guest list into an invite-only event", () => {
  it("invites only the new valid addresses, each with its own link, and says what was skipped", async () => {
    const id = await makeEvent();
    await invite(id, "old@example.com").run();
    const spy = mailSpy();
    const res = await addInvites(id, "ann@example.com, bo@example.com\nAnn@example.com; old@example.com jo@example");
    expect(res.status).toBe(303);
    expect(said(res)).toBe("Invited 2 guests. Already invited: old@example.com. Skipped, not email addresses: jo@example.");
    const guests = await invited(id);
    expect(guests.map(({ email }) => email)).toEqual(["ann@example.com", "bo@example.com", "old@example.com"]);
    expect(spy).toHaveBeenCalledTimes(1);
    const [url, init] = spy.mock.calls[0]!;
    expect(String(url)).toBe("https://api.resend.com/emails/batch");
    const mails = JSON.parse(String((init as RequestInit).body)) as Mail[];
    expect(mails.map(({ to }) => to)).toEqual(["ann@example.com", "bo@example.com"]);
    for (const mail of mails) expect(mail.text).toContain(`/i/${guests.find(({ email }) => email === mail.to)!.token}`);
  });

  it("stops at the plan's guest limit and names who didn't fit", async () => {
    const id = await makeEvent("guests_25");
    await env.DB.batch(Array.from({ length: 24 }, (_, i) => invite(id, `guest-${i}@example.com`)));
    mailSpy();
    const res = await addInvites(id, "ann@example.com\nbo@example.com\ncy@example.com");
    expect(said(res)).toBe("Invited 1 guest. The guest list is full, so these weren’t invited: bo@example.com, cy@example.com.");
    expect(await invited(id)).toHaveLength(25);
  });

  it("keeps the guests on the list when the emails can't be sent, and says to resend", async () => {
    const id = await makeEvent();
    mailSpy(500);
    const res = await addInvites(id, "ann@example.com bo@example.com");
    expect(res.status).toBe(303);
    expect(said(res)).toBe("Invited 2 guests. Couldn’t email ann@example.com, bo@example.com yet. Reload the page later and press Resend beside them.");
    expect(await invited(id)).toHaveLength(2);
  });

  it("invites past the host's hourly email limit, but emails only those within it", async () => {
    const id = await makeEvent();
    await env.DB.batch(Array.from({ length: HOST_EMAILS_PER_HOUR - 1 }, () => env.DB.prepare("INSERT INTO invite_sends (sender, sent_at) VALUES (?, ?)").bind(HOST, Date.now() - 60_000)));
    const spy = mailSpy();
    const res = await addInvites(id, "ann@example.com bo@example.com");
    expect(said(res)).toBe("Invited 2 guests. Couldn’t email bo@example.com yet. Reload the page later and press Resend beside them.");
    const mails = JSON.parse(String((spy.mock.calls[0]![1] as RequestInit).body)) as Mail[];
    expect(mails.map(({ to }) => to)).toEqual(["ann@example.com"]);
  });

  it("refuses a list with no email address in it, or too many at once", async () => {
    const id = await makeEvent();
    const spy = mailSpy();
    const none = await addInvites(id, "Ann, Bo");
    expect(none.status).toBe(400);
    expect(await none.text()).toBe("None of these is an email address: ann, bo.");
    const tooMany = await addInvites(id, Array.from({ length: 101 }, (_, i) => `guest-${i}@example.com`).join("\n"));
    expect(tooMany.status).toBe(400);
    expect(await tooMany.text()).toBe("Paste up to 100 addresses at a time.");
    expect(await invited(id)).toHaveLength(0);
    expect(spy).not.toHaveBeenCalled();
  });

  it("adds a single address as before, with one email and nothing more to say", async () => {
    const id = await makeEvent();
    const spy = mailSpy();
    const res = await addInvites(id, " Ann@Example.com ");
    expect(res.status).toBe(303);
    expect(said(res)).toBeNull();
    expect(String(spy.mock.calls[0]![0])).toBe("https://api.resend.com/emails");
    expect((await invited(id)).map(({ email }) => email)).toEqual(["ann@example.com"]);
    expect(await (await addInvites(id, "jo@example")).text()).toBe("Enter a valid email address.");
  });
});

describe("the Who can join sheet", () => {
  it("has a field that takes several lines, and says a list can be pasted", async () => {
    const id = await makeEvent();
    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}/settings`, { headers: { cookie: COOKIE } })).text();
    expect(page).toMatch(/<textarea name="email"[^>]*aria-describedby="invite-hint"/);
    expect(page).toContain("paste a list from a spreadsheet or your contacts");
  });
});

describe("the host page after a save", () => {
  it("passes on what the save had to say", () => {
    const page = { path: "/host/events/7/settings", status: 200, contentType: "text/html", body: "<div>" };
    expect(readSaveAnswer({ ...page, search: "?said=Invited+2+guests." })).toEqual({ isSaved: true, said: "Invited 2 guests." });
    expect(readSaveAnswer({ ...page, search: "" })).toEqual({ isSaved: true });
  });
});
