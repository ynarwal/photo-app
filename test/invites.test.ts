import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://example.com";
const PHOTO_A = "aaaaaaaa-1111-0000-0000-000000000001";
const PHOTO_B = "bbbbbbbb-1111-0000-0000-000000000002";
const TOKEN_A = "1a".repeat(16);
const TOKEN_B = "1b".repeat(16);

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string) {
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(`tok-${email}`), email, Date.now() + 3600_000)
    .run();
  return `session=tok-${email}`;
}

async function makeEvent(host: string, token: string, photo: string) {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, invite_only) VALUES (?, ?, ?, ?, ?, 1) RETURNING id")
    .bind(host, "Invite party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(photo, row!.id, "Ann", "image/jpeg", Date.now())
    .run();
  await env.PHOTOS.put(`events/${row!.id}/${photo}/thumb`, "thumb");
  return row!.id;
}

const get = (path: string, cookie = "") => exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie }, redirect: "manual" });
const post = (path: string, cookie: string, fields: Record<string, string>) =>
  exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", headers: { cookie }, body: new URLSearchParams(fields), redirect: "manual" });

afterEach(() => vi.restoreAllMocks());

async function expectEmailPage(res: Response) {
  const text = await res.text();
  expect(res.status).toBe(200);
  expect(text).toContain('type="email"');
  expect(text).not.toContain("Invite party");
  expect(text).not.toMatch(/-1111-0000-0000-/);
}

describe("invite-only events", () => {
  it("lets an invited guest in through their own link only", async () => {
    const host = await signIn("invites-a@example.com");
    const idA = await makeEvent("invites-a@example.com", TOKEN_A, PHOTO_A);
    await makeEvent("invites-b@example.com", TOKEN_B, PHOTO_B);
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));

    const added = await post(`/host/events/${idA}/invites`, host, { email: "Guest@Example.com" });
    expect(added.status).toBe(303);
    const mail = JSON.parse(String(spy.mock.calls[0]![1]!.body));
    expect(mail.to).toBe("guest@example.com");
    const inviteToken = /\/i\/([0-9a-f]{32})/.exec(mail.text)![1]!;
    expect(mail.text).toContain('You got this because the host of “Invite party” added your email to the guest list.');
    expect(mail.html).toContain("added your email to the guest list.");

    await expectEmailPage(await get(`/e/${TOKEN_A}`));
    expect((await get(`/e/${TOKEN_A}/photos/${PHOTO_A}/thumb`)).status).toBe(404);
    expect((await get(`/e/${TOKEN_A}/manifest.webmanifest`)).status).toBe(404);

    const opened = await get(`/i/${inviteToken}`);
    expect(opened.status).toBe(303);
    expect(opened.headers.get("location")).toBe(`/e/${TOKEN_A}`);
    const cookie = opened.headers.get("set-cookie")!.split(";")[0]!;

    expect((await get(`/e/${TOKEN_A}`, `${cookie}; guest_name=Bob`)).status).toBe(200);
    expect((await get(`/e/${TOKEN_A}/photos/${PHOTO_A}/thumb`, cookie)).status).toBe(200);
    await expectEmailPage(await get(`/e/${TOKEN_B}`, `${cookie}; guest_name=Bob`));
    expect((await get(`/e/${TOKEN_B}/photos/${PHOTO_B}/thumb`, cookie)).status).toBe(404);
  });

  it("keeps one invite and sends one email when the same address is invited twice, until the host presses Resend", async () => {
    const host = await signIn("invites-d@example.com");
    const id = await makeEvent("invites-d@example.com", "1d".repeat(16), "dddddddd-1111-0000-0000-000000000004");
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    for (let i = 0; i < 2; i++) {
      expect((await post(`/host/events/${id}/invites`, host, { email: "again@example.com" })).status).toBe(303);
    }
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM invites WHERE event_id = ?").bind(id).first()).toEqual({ n: 1 });
    expect((await post(`/host/events/${id}/invites/resend`, host, { email: "again@example.com" })).status).toBe(303);
    expect(spy).toHaveBeenCalledTimes(2);
    const links = spy.mock.calls.map((call) => /\/i\/[0-9a-f]{32}/.exec(JSON.parse(String(call[1]!.body)).text)![0]);
    expect(links[1]).toBe(links[0]);
    expect((await post(`/host/events/${id}/invites/resend`, host, { email: "never-invited@example.com" })).status).toBe(404);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("sends no invitation from a free event, which can't be invite-only", async () => {
    const host = await signIn("invites-free@example.com");
    const id = await makeEvent("invites-free@example.com", "9e".repeat(16), "eeeeeeee-1111-0000-0000-000000000007");
    await env.DB.prepare("UPDATE events SET plan = 'free', invite_only = 0 WHERE id = ?").bind(id).run();
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    expect((await post(`/host/events/${id}/invites`, host, { email: "stranger@example.com" })).status).toBe(403);
    expect(spy).not.toHaveBeenCalled();
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM invites WHERE event_id = ?").bind(id).first()).toEqual({ n: 0 });
  });

  it("still lets the host open their own event, and unknown personal links get 404", async () => {
    const host = await signIn("invites-a@example.com");
    expect((await get(`/e/${TOKEN_A}`, `${host}; guest_name=Host`)).status).toBe(200);
    expect((await get(`/i/${"0".repeat(32)}`)).status).toBe(404);
  });

  it("opens again with the plain link once the host turns invite-only off", async () => {
    const host = await signIn("invites-a@example.com");
    const id = await makeEvent("invites-c@example.com", "1c".repeat(16), "cccccccc-1111-0000-0000-000000000003");
    const hostC = await signIn("invites-c@example.com");
    await expectEmailPage(await get(`/e/${"1c".repeat(16)}`, "guest_name=Bob"));
    expect((await post(`/host/events/${id}/invite-only`, host, {})).status).toBe(404);
    expect((await post(`/host/events/${id}/invite-only`, hostC, {})).status).toBe(303);
    expect((await get(`/e/${"1c".repeat(16)}`, "guest_name=Bob")).status).toBe(200);
  });

  it("turns off a removed guest's link only, keeps their photos, and only for the event's host", async () => {
    const host = await signIn("invites-r@example.com");
    const other = await signIn("invites-s@example.com");
    const token = "1e".repeat(16);
    const id = await makeEvent("invites-r@example.com", token, "eeeeeeee-1111-0000-0000-000000000005");
    const goneToken = "e1".repeat(16);
    const staysToken = "e2".repeat(16);
    const insert = "INSERT INTO invites (event_id, email, token, created_at) VALUES (?, ?, ?, ?)";
    await env.DB.prepare(insert).bind(id, "gone@example.com", goneToken, Date.now()).run();
    await env.DB.prepare(insert).bind(id, "stays@example.com", staysToken, Date.now()).run();
    const goneCookie = `invite=${goneToken}; guest_name=Bob`;
    const staysCookie = `invite=${staysToken}; guest_name=Bob`;
    expect((await get(`/e/${token}`, goneCookie)).status).toBe(200);
    expect(await (await get(`/host/events/${id}`, host)).text()).toContain("gone@example.com");

    expect((await post(`/host/events/${id}/invites/remove`, other, { email: "gone@example.com" })).status).toBe(404);
    expect((await get(`/e/${token}`, goneCookie)).status).toBe(200);

    expect((await post(`/host/events/${id}/invites/remove`, host, { email: "gone@example.com" })).status).toBe(303);
    expect((await get(`/i/${goneToken}`)).status).toBe(404);
    await expectEmailPage(await get(`/e/${token}`, goneCookie));
    expect((await get(`/e/${token}`, staysCookie)).status).toBe(200);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(id).first()).toEqual({ n: 1 });
  });
});

describe("the email page of an invite-only event", () => {
  it("emails an invited guest their link and tells an uninvited address the same thing", async () => {
    const token = "1f".repeat(16);
    const id = await makeEvent("invites-f@example.com", token, "ffffffff-1111-0000-0000-000000000006");
    const inviteToken = "f1".repeat(16);
    await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, ?, ?, ?)").bind(id, "in@example.com", inviteToken, Date.now()).run();
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));

    const page = await get(`/e/${token}`);
    expect(page.status).toBe(200);
    const pageText = await page.text();
    expect(pageText).toContain('type="email"');
    expect(pageText).not.toContain("Invite party");
    expect(pageText).not.toContain("ffffffff-1111");

    const invited = await post(`/e/${token}/invite-link`, "", { email: " In@Example.com " });
    const uninvited = await post(`/e/${token}/invite-link`, "", { email: "out@example.com" });
    expect(invited.status).toBe(200);
    const answer = await uninvited.text();
    expect(await invited.text()).toBe(answer);
    expect(answer).toContain(`<form action="/e/${token}"><button type="submit" class="secondary">Use a different email</button></form>`);
    expect(spy).toHaveBeenCalledTimes(1);
    const mail = JSON.parse(String(spy.mock.calls[0]![1]!.body));
    expect(mail.to).toBe("in@example.com");
    expect(mail.text).toContain(`/i/${inviteToken}`);
  });

  it("sends nothing for an event that is not invite-only", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    expect((await post(`/e/${"0".repeat(32)}/invite-link`, "", { email: "x@example.com" })).status).toBe(404);
    expect(spy).not.toHaveBeenCalled();
  });
});

const encode = (text: string) => [...text].map((ch) => `%${ch.charCodeAt(0).toString(16)}`).join("");
const send = (method: string, path: string, cookie = "") => exports.default.fetch(`${ORIGIN}${path}`, { method, headers: { cookie }, redirect: "manual" });

async function inviteGuest(id: number, inviteToken: string) {
  await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, ?, ?, ?)").bind(id, "edge@example.com", inviteToken, Date.now()).run();
  return `invite=${inviteToken}`;
}

async function lock(id: number) {
  await env.DB.prepare("UPDATE events SET password_hash = 'x', password_salt = 'y' WHERE id = ?").bind(id).run();
}

describe("a personal invite link", () => {
  it("opens only with GET on the path as sent, while the event is live", async () => {
    const token = "2a".repeat(16);
    const id = await makeEvent("invites-edge@example.com", token, "aaaaaaaa-2222-0000-0000-000000000001");
    const inviteToken = "a2".repeat(16);
    await inviteGuest(id, inviteToken);

    const opened = await get(`/i/${inviteToken}`);
    expect(opened.status).toBe(303);
    expect(opened.headers.get("location")).toBe(`/e/${token}`);
    expect(opened.headers.get("set-cookie")).toBe(`invite=${inviteToken}; Path=/e/${token}; Max-Age=7776000; HttpOnly; Secure; SameSite=Lax`);

    const refused = [
      ["HEAD", `/i/${inviteToken}`],
      ["POST", `/i/${inviteToken}`],
      ["PUT", `/i/${inviteToken}`],
      ["GET", `/i/${inviteToken}/`],
      ["GET", `/i/${inviteToken.toUpperCase()}`],
      ["GET", `/i/${inviteToken.slice(1)}`],
      ["GET", `/i/${encode(inviteToken)}`],
      ["GET", `/i/%${inviteToken.charCodeAt(0).toString(16)}${inviteToken.slice(1)}`],
      ["GET", `/i/${"0".repeat(32)}`],
    ];
    for (const [method, path] of refused) {
      const res = await send(method!, path!);
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(res.headers.get("set-cookie"), `${method} ${path}`).toBeNull();
    }

    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, id).run();
    expect((await get(`/i/${inviteToken}`)).status).toBe(404);
  });
});

describe("asking for a personal link again", () => {
  it("answers only POST on the path as sent, and refuses everything else as the event's other routes do", async () => {
    const token = "2b".repeat(16);
    const id = await makeEvent("invites-edge@example.com", token, "bbbbbbbb-2222-0000-0000-000000000002");
    const invite = await inviteGuest(id, "b2".repeat(16));
    const sent = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const ask = (path: string, cookie = "") => post(path, cookie, { email: "edge@example.com" });

    const refused = [
      ["GET", `/e/${token}/invite-link`],
      ["HEAD", `/e/${token}/invite-link`],
      ["PUT", `/e/${token}/invite-link`],
      ["POST", `/e/${token}/invite-link/`],
      ["POST", `/e/${token.toUpperCase()}/invite-link`],
      ["POST", `/e/${encode(token)}/invite-link`],
      ["POST", `/e/${token}/invite-${encode("link")}`],
    ];
    for (const [method, path] of refused) {
      const res = method === "POST" ? await ask(path!) : await send(method!, path!);
      expect(res.status, `${method} ${path}`).toBe(404);
    }
    expect((await ask(`/e/${token}/invite-${encode("link")}`, invite)).status).toBe(404);
    expect(sent).not.toHaveBeenCalled();

    await lock(id);
    expect((await ask(`/e/${token}/invite-link`)).status).toBe(200);
    expect(sent).toHaveBeenCalledTimes(1);
    const lockedEncoded = await ask(`/e/${token}/invite-${encode("link")}`, invite);
    expect(lockedEncoded.status).toBe(401);
    expect(await lockedEncoded.text()).toBe("Password required.");
    expect((await ask(`/e/${encode(token)}/invite-link`, invite)).status).toBe(404);
    expect((await send("GET", `/e/${token}/invite-link`, invite)).status).toBe(401);
    expect(sent).toHaveBeenCalledTimes(1);

    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, id).run();
    expect((await ask(`/e/${token}/invite-link`)).status).toBe(404);
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it("answers a password-protected event that isn't invite-only with the password check", async () => {
    const token = "2c".repeat(16);
    const id = await makeEvent("invites-edge@example.com", token, "cccccccc-2222-0000-0000-000000000003");
    await env.DB.prepare("UPDATE events SET invite_only = 0 WHERE id = ?").bind(id).run();
    const sent = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    expect((await post(`/e/${token}/invite-link`, "", { email: "edge@example.com" })).status).toBe(404);
    expect((await post(`/e/${token}/invite-${encode("link")}`, "", { email: "edge@example.com" })).status).toBe(404);

    await lock(id);
    expect((await post(`/e/${token}/invite-link`, "", { email: "edge@example.com" })).status).toBe(404);
    const encoded = await post(`/e/${token}/invite-${encode("link")}`, "", { email: "edge@example.com" });
    expect(encoded.status).toBe(401);
    expect(await encoded.text()).toBe("Password required.");
    expect((await send("PUT", `/e/${token}/invite-link`)).status).toBe(401);
    expect((await send("HEAD", `/e/${token}/invite-link`)).status).toBe(401);
    expect(sent).not.toHaveBeenCalled();
  });
});

describe("an invitation that can't be sent", () => {
  it("is refused for an address that isn't one, without saving or emailing anything", async () => {
    const host = await signIn("invites-bad@example.com");
    const id = await makeEvent("invites-bad@example.com", crypto.randomUUID().replaceAll("-", ""), "eeeeeeee-1111-0000-0000-00000000000b");
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    for (const email of ["", "raj", `${"r".repeat(250)}@example.com`]) expect((await post(`/host/events/${id}/invites`, host, { email })).status, email).toBe(400);
    expect(spy).not.toHaveBeenCalled();
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM invites WHERE event_id = ?").bind(id).first("n")).toBe(0);
  });

  it("tells the host the guest was added when the email fails, and sends the same link when they press Resend", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const host = await signIn("invites-down@example.com");
    const id = await makeEvent("invites-down@example.com", crypto.randomUUID().replaceAll("-", ""), "eeeeeeee-1111-0000-0000-00000000000c");
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 500 }));
    const linkIn = (call: number) => /\/i\/[0-9a-f]{32}/.exec(JSON.parse(String(spy.mock.calls[call]![1]!.body)).text)![0];
    const failed = await post(`/host/events/${id}/invites`, host, { email: "raj@example.com" });
    expect(failed.status).toBe(502);
    expect(await failed.text()).toBe("raj@example.com is on the guest list, but we couldn’t send the email. Reload the page, then press Resend beside their address.");
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM invites WHERE event_id = ? AND email = 'raj@example.com'").bind(id).first("n")).toBe(1);
    const triedOnce = spy.mock.calls.length;
    spy.mockImplementation(async () => new Response("{}", { status: 200 }));
    expect((await post(`/host/events/${id}/invites`, host, { email: "raj@example.com" })).status).toBe(303);
    expect(spy.mock.calls.length).toBe(triedOnce);
    expect((await post(`/host/events/${id}/invites/resend`, host, { email: "raj@example.com" })).status).toBe(303);
    expect(linkIn(triedOnce)).toBe(linkIn(0));
  });
});
