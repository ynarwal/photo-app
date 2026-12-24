import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { notFound } from "../src/core/html";

const ORIGIN = "https://example.com";
const HOST = "unrouted-host@example.com";
const EVENT_NAME = "Unrouted party";
const PASSWORD = "open-sesame";
const METHODS = ["GET", "POST", "HEAD", "PUT"];

const NOT_FOUND = "404 not found page";
const NOT_FOUND_HEAD = "404 no body";
const PASSWORD_REQUIRED = "401 Password required.";
const PASSWORD_REQUIRED_HEAD = "401 no body";
const PASSWORD_PAGE = "401 password page";
const WRONG_PASSWORD = "401 wrong password page";
const INVITE_PAGE = "200 invite page";
const EVENT_PAGE = "200 event page, sets guest_id_:token=<value>; Path=/e/:token; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax, guest_event_:id=<value>; Path=/e; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax";
const TO_EVENT = "303 no body, to /e/:token";
const UNLOCKED = "303 no body, to /e/:token, sets event_access=<value>; Path=/e/:token; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax";

type Kind = "open" | "inviteOnly" | "locked" | "unlocked" | "lockedInviteOnly" | "expired" | "unknown";
type Event = { id: number | null; token: string; cookie: string };
type Answers = Record<Kind, string>;

const everywhere = (answer: string): Answers => ({ open: answer, inviteOnly: answer, locked: answer, unlocked: answer, lockedInviteOnly: answer, expired: answer, unknown: answer });
const lockedOnly = (locked: string, otherwise: string): Answers => ({ ...everywhere(otherwise), locked });

// POST and PUT send the right password unless the row names a body. :encoded is the token percent-encoded, :upper in capitals.
const ANSWERS: Record<string, Answers> = {
  "GET /e/:token": { open: EVENT_PAGE, inviteOnly: INVITE_PAGE, locked: PASSWORD_PAGE, unlocked: EVENT_PAGE, lockedInviteOnly: INVITE_PAGE, expired: NOT_FOUND, unknown: NOT_FOUND },
  "POST /e/:token": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),
  "HEAD /e/:token": lockedOnly(PASSWORD_REQUIRED_HEAD, NOT_FOUND_HEAD),
  "PUT /e/:token": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),

  "GET /e/:token/": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),
  "POST /e/:token/": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),
  "HEAD /e/:token/": lockedOnly(PASSWORD_REQUIRED_HEAD, NOT_FOUND_HEAD),
  "PUT /e/:token/": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),

  "GET /e/:token/nothing-here": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),
  "POST /e/:token/nothing-here": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),
  "HEAD /e/:token/nothing-here": lockedOnly(PASSWORD_REQUIRED_HEAD, NOT_FOUND_HEAD),
  "PUT /e/:token/nothing-here": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),

  "GET /e/:token/nothing/here/either": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),
  "POST /e/:token/nothing/here/either": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),

  "GET /e/:token/digest": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),
  "HEAD /e/:token/digest": lockedOnly(PASSWORD_REQUIRED_HEAD, NOT_FOUND_HEAD),
  "PUT /e/:token/digest": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),

  "POST /e/:token/manifest.webmanifest": everywhere(NOT_FOUND),
  "PUT /e/:token/manifest.webmanifest": everywhere(NOT_FOUND),

  "GET /e/:token/password": everywhere(NOT_FOUND),
  "POST /e/:token/password": { open: TO_EVENT, inviteOnly: NOT_FOUND, locked: UNLOCKED, unlocked: UNLOCKED, lockedInviteOnly: NOT_FOUND, expired: NOT_FOUND, unknown: NOT_FOUND },
  "POST /e/:token/password password=nope": { open: TO_EVENT, inviteOnly: NOT_FOUND, locked: WRONG_PASSWORD, unlocked: WRONG_PASSWORD, lockedInviteOnly: NOT_FOUND, expired: NOT_FOUND, unknown: NOT_FOUND },
  "HEAD /e/:token/password": everywhere(NOT_FOUND_HEAD),
  "PUT /e/:token/password": everywhere(NOT_FOUND),

  "GET /e/:token/password/": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),
  "POST /e/:token/password/": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),

  "GET /e/:token/p%61ssword": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),
  "POST /e/:token/p%61ssword": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),
  "POST /e/:token/p%61ssword password=nope": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),
  "HEAD /e/:token/p%61ssword": lockedOnly(PASSWORD_REQUIRED_HEAD, NOT_FOUND_HEAD),
  "PUT /e/:token/p%61ssword": lockedOnly(PASSWORD_REQUIRED, NOT_FOUND),

  "GET /e/:encoded": everywhere(NOT_FOUND),
  "POST /e/:encoded": everywhere(NOT_FOUND),
  "GET /e/:encoded/nothing-here": everywhere(NOT_FOUND),
  "POST /e/:encoded/nothing-here": everywhere(NOT_FOUND),
  "HEAD /e/:encoded/nothing-here": everywhere(NOT_FOUND_HEAD),
  "PUT /e/:encoded/nothing-here": everywhere(NOT_FOUND),
  "GET /e/:encoded/password": everywhere(NOT_FOUND),
  "POST /e/:encoded/password": everywhere(NOT_FOUND),
  "POST /e/:encoded/password password=nope": everywhere(NOT_FOUND),
  "HEAD /e/:encoded/password": everywhere(NOT_FOUND_HEAD),
  "PUT /e/:encoded/password": everywhere(NOT_FOUND),

  "GET /e/:upper/nothing-here": everywhere(NOT_FOUND),
  "POST /e/:upper/password": everywhere(NOT_FOUND),
  "GET /e/:token0/nothing-here": everywhere(NOT_FOUND),
  "POST /e/:token0/password": everywhere(NOT_FOUND),

  "GET /%65/:token/nothing-here": everywhere(NOT_FOUND),
  "POST /%65/:token/nothing-here": everywhere(NOT_FOUND),
  "HEAD /%65/:token/nothing-here": everywhere(NOT_FOUND_HEAD),
  "PUT /%65/:token/nothing-here": everywhere(NOT_FOUND),
  "POST /%65/:token/password": everywhere(NOT_FOUND),
  "GET /x/:token/nothing-here": everywhere(NOT_FOUND),
  "POST /x/:token/password": everywhere(NOT_FOUND),
};

// Only a wrong password posted to the form itself counts towards the limit.
const PASSWORD_ATTEMPTS: Record<Kind, number> = { open: 0, inviteOnly: 0, locked: 1, unlocked: 1, lockedInviteOnly: 0, expired: 0, unknown: 0 };

const PATHS_OUTSIDE_EVENTS = ["/e", "/e/", "/e//x", "/e//password", "/e/not-a-token", "/e/not-a-token/x", "/e/not-a-token/password", "/nothing-here", "/host/nothing-here", "/i/nothing-here"];

const NOT_FOUND_BODY = await notFound().text();
let sessionCount = 0;
const events = {} as Record<Kind, Event>;

async function hash(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hostCookie() {
  const token = `tok-unrouted-${++sessionCount}-${crypto.randomUUID()}`;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), HOST, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

function newToken() {
  return crypto.randomUUID().replace(/-/g, "");
}

async function makeEvent(): Promise<Event> {
  const token = newToken();
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, ?, '2026-06-01', ?, ?, ?) RETURNING id",
  )
    .bind(HOST, EVENT_NAME, token, Date.now(), Date.now() + 90 * 86400_000)
    .first<{ id: number }>();
  return { id: row!.id, token, cookie: "" };
}

async function protect(event: Event) {
  const res = await exports.default.fetch(`${ORIGIN}/host/events/${event.id}/password`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie: await hostCookie(), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ protect: "1", password: PASSWORD }),
  });
  expect(res.status).toBe(303);
}

async function makeInviteOnly(event: Event) {
  await env.DB.prepare("UPDATE events SET invite_only = 1 WHERE id = ?").bind(event.id).run();
}

async function send(method: string, path: string, cookie: string, form = `password=${PASSWORD}`) {
  const hasBody = method === "POST" || method === "PUT";
  return exports.default.fetch(`${ORIGIN}${path}`, {
    method,
    redirect: "manual",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body: hasBody ? form : null,
  });
}

function pageName(res: Response, body: string, token: string): string {
  const type = res.headers.get("content-type");
  const isHtml = type === "text/html; charset=utf-8";
  if (body === "") return "no body";
  if (isHtml && body === NOT_FOUND_BODY) return "not found page";
  if (type === "text/plain; charset=utf-8" && body === "Password required.") return "Password required.";
  const isPasswordForm = isHtml && body.includes(`<form method="post" action="/e/${token}/password">`);
  if (isPasswordForm && body.includes("That password is wrong. Try again.")) return "wrong password page";
  if (isPasswordForm && !body.includes('role="alert"')) return "password page";
  const isInvitePage = isHtml && body.includes(`action="/e/${token}/invite-link"`) && body.includes("This event is invite-only.");
  if (isInvitePage && !body.includes(EVENT_NAME)) return "invite page";
  if (isHtml && res.status === 200 && body.includes(EVENT_NAME)) return "event page";
  return `unexpected ${type}: ${body.slice(0, 80)}`;
}

async function answer(res: Response, token: string): Promise<string> {
  const body = await res.text();
  const parts = [`${res.status} ${pageName(res, body, token)}`];
  const location = res.headers.get("location");
  const cookie = res.headers.getSetCookie().map((set) => set.replace(/=[^;]+;/, "=<value>;").replace(/^guest_event_\d+/, "guest_event_:id")).join(", ");
  if (location) parts.push(`to ${location}`);
  if (cookie) parts.push(`sets ${cookie}`);
  return parts.join(", ").replaceAll(token, ":token");
}

function requestFor(row: string, token: string) {
  const [method, template, form] = row.split(" ");
  const encoded = [...token].map((ch) => `%${ch.charCodeAt(0).toString(16)}`).join("");
  const path = template!
    .replace(":token0", `${token}0`)
    .replace(":token", token)
    .replace(":encoded", encoded)
    .replace(":upper", token.toUpperCase());
  return { method: method!, path, form };
}

beforeAll(async () => {
  events.open = await makeEvent();
  events.inviteOnly = await makeEvent();
  await makeInviteOnly(events.inviteOnly);
  events.locked = await makeEvent();
  await protect(events.locked);
  events.unlocked = await makeEvent();
  await protect(events.unlocked);
  const entered = await send("POST", `/e/${events.unlocked.token}/password`, "");
  expect(entered.status).toBe(303);
  events.unlocked.cookie = entered.headers.get("set-cookie")!.split(";")[0]!;
  events.lockedInviteOnly = await makeEvent();
  await protect(events.lockedInviteOnly);
  await makeInviteOnly(events.lockedInviteOnly);
  events.expired = await makeEvent();
  await protect(events.expired);
  await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, events.expired.id).run();
  events.unknown = { id: null, token: newToken(), cookie: "" };
});

describe("a path under /e/ that no route answers", () => {
  for (const kind of Object.keys(PASSWORD_ATTEMPTS) as Kind[]) {
    it(`gets the invite and password gates' answer, or not found, on ${kind} events`, async () => {
      const event = events[kind];
      const expected: Record<string, string> = {};
      const actual: Record<string, string> = {};
      for (const [row, answers] of Object.entries(ANSWERS)) {
        const { method, path, form } = requestFor(row, event.token);
        expected[row] = answers[kind];
        actual[row] = await answer(await send(method, path, event.cookie, form), event.token);
      }
      expect(actual).toEqual(expected);
      const attempts = await env.DB.prepare("SELECT COUNT(*) AS n FROM password_attempts WHERE event_id = ?").bind(event.id).first<{ n: number }>();
      expect(attempts!.n, "wrong passwords recorded").toBe(PASSWORD_ATTEMPTS[kind]);
    });
  }
});

describe("a path outside any event", () => {
  it("is not found for every method", async () => {
    const expected: string[] = [];
    const actual: string[] = [];
    for (const path of PATHS_OUTSIDE_EVENTS) {
      for (const method of METHODS) {
        expected.push(`${method} ${path}: ${method === "HEAD" ? NOT_FOUND_HEAD : NOT_FOUND}`);
        actual.push(`${method} ${path}: ${await answer(await send(method, path, ""), "never-a-token")}`);
      }
    }
    expect(actual).toEqual(expected);
  });
});
