import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { notFound } from "../src/core/html";

const ORIGIN = "https://example.com";
const HOST = "doors@example.com";
const HOST_COOKIE = "session=tok-doors";
const EVENT_NAME = "Secret garden party";
const GUEST = "Zelda Quill";
const ALBUM = "Rose tent";
const PASSWORD = "open-sesame";
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"];
const DOOR_PAGES = ["/slideshow", "/album"];
const LOCKED = "d001".repeat(8);
const INVITE_ONLY = "d002".repeat(8);
const BOTH = "d003".repeat(8);
const EXPIRED = "d004".repeat(8);
const OPENED = "d005".repeat(8);
const UNKNOWN = "d00f".repeat(8);
const INVITE = "1d".repeat(16);
const PHOTO_IDS = [1, 2, 3].map((n) => `dddddddd-0000-4000-8000-00000000000${n}`);

type Setup = { isLocked?: boolean; isInviteOnly?: boolean; expiresAt?: number };

let photosMade = 0;

async function makeEvent(token: string, { isLocked = false, isInviteOnly = false, expiresAt = Date.now() + 86_400_000 }: Setup): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan, invite_only) VALUES (?, ?, '2027-01-16', ?, ?, ?, 'guests_25', ?) RETURNING id")
    .bind(HOST, EVENT_NAME, token, Date.now(), expiresAt, isInviteOnly ? 1 : 0)
    .first<{ id: number }>();
  const id = row!.id;
  await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, ?, 1)").bind(id, ALBUM).run();
  if (token === LOCKED || token === INVITE_ONLY || token === BOTH) {
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, 'image/jpeg', 1)").bind(PHOTO_IDS[photosMade++], id, GUEST).run();
  }
  if (isLocked) await setPassword(id, PASSWORD);
  return id;
}

async function setPassword(id: number, password: string | null) {
  const fields: Record<string, string> = password === null ? {} : { protect: "1", password };
  const saved = await exports.default.fetch(`${ORIGIN}/host/events/${id}/password`, { method: "POST", redirect: "manual", headers: { cookie: HOST_COOKIE }, body: new URLSearchParams(fields) });
  expect(saved.status).toBe(303);
}

function ask(path: string, method = "GET", cookie = "") {
  return exports.default.fetch(`${ORIGIN}${path}`, { method, redirect: "manual", headers: { cookie } });
}

function enter(token: string, fields: Record<string, string>, ip = "10.0.0.1") {
  return exports.default.fetch(`${ORIGIN}/e/${token}/password`, { method: "POST", redirect: "manual", headers: { "cf-connecting-ip": ip }, body: new URLSearchParams(fields) });
}

function expectNothingFromInside(text: string, label: string) {
  for (const secret of [...PHOTO_IDS, "dddddddd", GUEST, ALBUM, "1 photo", 'id="counter"']) expect(text, label).not.toContain(secret);
}

beforeAll(async () => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tok-doors"));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST, Date.now() + 3_600_000).run();
  await makeEvent(LOCKED, { isLocked: true });
  await makeEvent(INVITE_ONLY, { isInviteOnly: true });
  const both = await makeEvent(BOTH, { isLocked: true, isInviteOnly: true });
  await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, 'guest@example.com', ?, 1)").bind(both, INVITE).run();
  const expired = await makeEvent(EXPIRED, { isLocked: true });
  await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, expired).run();
  await makeEvent(OPENED, {});
});

describe("a visitor who isn't let in yet", () => {
  it("gets the password form on the slideshow and album pages, naming the page to go on to", async () => {
    for (const page of DOOR_PAGES) {
      const response = await ask(`/e/${LOCKED}${page}`);
      expect(response.status, page).toBe(401);
      const text = await response.text();
      expect(text).toContain(`<form method="post" action="/e/${LOCKED}/password">`);
      expect(text).toContain(`<input type="hidden" name="page" value="${page}">`);
      expect(text).toContain('type="password"');
      const eventPage = await (await ask(`/e/${LOCKED}`)).text();
      expect(text.replace(/<input type="hidden"[^>]*>/, "")).toBe(eventPage);
    }
  });

  it("gets the event page's email form on the slideshow and album pages of an invite-only event", async () => {
    for (const token of [INVITE_ONLY, BOTH]) {
      const eventPage = await (await ask(`/e/${token}`)).text();
      expect(eventPage).toContain(`action="/e/${token}/invite-link"`);
      expect(eventPage).not.toContain(EVENT_NAME);
      for (const page of DOOR_PAGES) {
        const response = await ask(`/e/${token}${page}`);
        expect(response.status, page).toBe(404);
        expect(await response.text()).toBe(eventPage);
      }
    }
  });

  it("is asked for the password once invited, when the event has both", async () => {
    for (const page of DOOR_PAGES) {
      const response = await ask(`/e/${BOTH}${page}`, "GET", `invite=${INVITE}`);
      expect(response.status).toBe(401);
      const text = await response.text();
      expect(text).toContain(`name="page" value="${page}"`);
      expectNothingFromInside(text, page);
    }
  });

  it("sees no photo, guest, album or count on these pages or their feeds, whatever the method", async () => {
    const rests = ["/slideshow", "/slideshow/", "/slideshow/photos", `/slideshow/photos?after=${PHOTO_IDS[0]}`, "/slidesho%77", "/album", "/album/", "/albu%6d", "/albums"];
    for (const [token, status] of [[LOCKED, 401], [INVITE_ONLY, 404], [BOTH, 404]] as const) {
      for (const rest of rests) {
        for (const method of METHODS) {
          const label = `${method} ${token.slice(0, 4)}${rest}`;
          const response = await ask(`/e/${token}${rest}`, method);
          expect(response.status, label).toBe(status);
          expect(response.headers.get("set-cookie"), label).toBeNull();
          const text = await response.text();
          expectNothingFromInside(text, label);
          const isForm = method === "GET" && DOOR_PAGES.includes(rest);
          expect(text.includes("<form"), label).toBe(isForm);
          if (token !== LOCKED) expect(text, label).not.toContain(EVENT_NAME);
        }
      }
    }
  });

  it("can't tell an expired event from one that never existed", async () => {
    const missing = await notFound().text();
    for (const token of [EXPIRED, UNKNOWN]) {
      for (const page of ["", ...DOOR_PAGES, "/slideshow/photos"]) {
        const response = await ask(`/e/${token}${page}`);
        expect(response.status, page).toBe(404);
        expect(await response.text(), page).toBe(missing);
      }
      for (const page of ["", ...DOOR_PAGES]) {
        const response = await enter(token, { password: PASSWORD, page });
        expect(response.status, page).toBe(404);
        expect(response.headers.get("location")).toBeNull();
        expect(await response.text()).toBe(missing);
      }
    }
  });
});

describe("the right password", () => {
  it("goes on to the page that was asked for, and opens it", async () => {
    for (const page of ["", ...DOOR_PAGES]) {
      const entered = await enter(LOCKED, { password: PASSWORD, page });
      expect(entered.status).toBe(303);
      expect(entered.headers.get("location")).toBe(`/e/${LOCKED}${page}`);
      const cookie = entered.headers.get("set-cookie")!.split(";")[0]!;
      const opened = await ask(`/e/${LOCKED}${page}`, "GET", cookie);
      expect(opened.status).toBe(200);
      expect(await opened.text()).toContain(EVENT_NAME);
    }
  });

  it("never goes anywhere but this event's own pages", async () => {
    const pages = ["https://evil.example", "//evil.example", "/\\evil.example", ".evil.example", "@evil.example", "/../../host", `/../${INVITE_ONLY}`, "/slideshow/../../x", "/slideshow/photos", "/SLIDESHOW", "slideshow", "/photos.zip", "/slideshow\r\nx: y"];
    for (const page of pages) {
      const entered = await enter(LOCKED, { password: PASSWORD, page });
      expect(entered.status, page).toBe(303);
      expect(entered.headers.get("location"), page).toBe(`/e/${LOCKED}`);
      const opened = await enter(OPENED, { password: PASSWORD, page });
      expect(opened.headers.get("location"), page).toBe(`/e/${OPENED}`);
    }
    const wrong = await (await enter(LOCKED, { password: "nope", page: '"><script>alert(1)</script>' }, "10.0.0.2")).text();
    expect(wrong).not.toContain("alert(1)");
  });

  it("still goes on to the page after wrong tries, and after too many", async () => {
    const ip = "10.0.0.3";
    for (let i = 0; i < 10; i++) {
      const wrong = await enter(LOCKED, { password: "nope", page: "/slideshow" }, ip);
      expect(wrong.status).toBe(401);
      expect(wrong.headers.get("set-cookie")).toBeNull();
      expect(await wrong.text()).toContain('name="page" value="/slideshow"');
    }
    const blocked = await enter(LOCKED, { password: PASSWORD, page: "/slideshow" }, ip);
    expect(blocked.status).toBe(429);
    expect(await blocked.text()).toContain('name="page" value="/slideshow"');
  });

  it("isn't needed any more once the host takes it off, and the form still goes on to the page", async () => {
    const opened = await enter(OPENED, { password: PASSWORD, page: "/slideshow" });
    expect(opened.status).toBe(303);
    expect(opened.headers.get("location")).toBe(`/e/${OPENED}/slideshow`);
  });
});

async function hostPage(token: string, page = ""): Promise<string> {
  const { id } = (await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>())!;
  return (await ask(`/host/events/${id}${page}`, "GET", HOST_COOKIE)).text();
}

describe("the host's share card", () => {
  const INVITED_ONLY = "Only guests you’ve invited can get in";
  const NEEDS_PASSWORD = "Guests will also need the password";

  it("says who the link lets in", async () => {
    const notes = { [OPENED]: [false, false], [LOCKED]: [false, true], [INVITE_ONLY]: [true, false], [BOTH]: [true, true] };
    for (const [token, [isInvitedOnly, needsPassword]] of Object.entries(notes)) {
      const page = await hostPage(token);
      expect(page.includes(INVITED_ONLY), token).toBe(isInvitedOnly);
      expect(page.includes(NEEDS_PASSWORD), token).toBe(needsPassword);
      expect(page.includes('id="invite-guest" data-sheet="join-sheet"'), token).toBe(isInvitedOnly);
    }
  });

  it("doesn't claim that invite-only stops the shared link, which asks for an email", async () => {
    const settings = await hostPage(INVITE_ONLY, "/settings");
    expect(settings).toContain("Anyone who opens the shared link or QR code is asked for their email");
    expect(settings).not.toContain("The shared link and QR code stop working");
  });
});

describe("the host's slideshow sheet", () => {
  async function sheetNote(token: string): Promise<string> {
    return /<div id="slideshow-note">(.*?)<\/div>/s.exec(await hostPage(token))![1]!;
  }

  it("says what the venue screen will need", async () => {
    expect(await sheetNote(OPENED)).toBe("");
    expect(await sheetNote(LOCKED)).toContain("The venue screen will ask for the event’s password first.");
    for (const token of [INVITE_ONLY, BOTH]) expect(await sheetNote(token)).toContain("sign in on the venue screen and press Start slideshow there");
  });
});
