import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it, vi } from "vitest";
import worker from "../src/index";
import { hashToken, isSessionDueForRenewal } from "../src/core/host-session";

const ORIGIN = "https://example.com";
const DAY_MS = 24 * 60 * 60 * 1000;
const HOST = "renewal@example.com";

async function sessionEndingIn(token: string, days: number) {
  const expiresAt = Date.now() + days * DAY_MS;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken(token), HOST, expiresAt).run();
  return expiresAt;
}

async function expiryOf(token: string) {
  return env.DB.prepare("SELECT expires_at FROM sessions WHERE token_hash = ?").bind(await hashToken(token)).first<number>("expires_at");
}

function visit(path: string, token: string, method = "GET") {
  return exports.default.fetch(`${ORIGIN}${path}`, { method, redirect: "manual", headers: { cookie: `session=${token}` } });
}

it("is due a day after the session was last extended, and not before", () => {
  const now = 1_800_000_000_000;
  expect(isSessionDueForRenewal(now + 30 * DAY_MS, now)).toBe(false);
  expect(isSessionDueForRenewal(now + 29 * DAY_MS + 60_000, now)).toBe(false);
  expect(isSessionDueForRenewal(now + 29 * DAY_MS - 60_000, now)).toBe(true);
  expect(isSessionDueForRenewal(now + 60_000, now)).toBe(true);
});

it("gives a host who comes back after weeks another 30 days, in the database and in the cookie", async () => {
  await sessionEndingIn("renew-old", 3);
  const before = Date.now();
  const response = await visit("/host", "renew-old");
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toBe("session=renew-old; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax");
  const expiresAt = await expiryOf("renew-old");
  expect(expiresAt).toBeGreaterThanOrEqual(before + 30 * DAY_MS);
  expect(expiresAt).toBeLessThanOrEqual(Date.now() + 30 * DAY_MS);
});

it("leaves a session extended within the last day alone", async () => {
  const expiresAt = await sessionEndingIn("renew-fresh", 29.5);
  const response = await visit("/host", "renew-fresh");
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(await expiryOf("renew-fresh")).toBe(expiresAt);
});

it("extends once, then leaves the next requests alone", async () => {
  await sessionEndingIn("renew-once", 10);
  await visit("/host", "renew-once");
  const extendedTo = await expiryOf("renew-once");
  const again = await visit("/host", "renew-once");
  expect(again.headers.get("set-cookie")).toBeNull();
  expect(await expiryOf("renew-once")).toBe(extendedTo);
});

it("extends from a host's event page as well", async () => {
  await sessionEndingIn("renew-event", 3);
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Renewal party', '2027-06-01', ?, ?) RETURNING id")
    .bind(HOST, "7e".repeat(16), Date.now())
    .first<{ id: number }>();
  const response = await visit(`/host/events/${event!.id}`, "renew-event");
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toContain("session=renew-event; Path=/; Max-Age=2592000");
  expect(await expiryOf("renew-event")).toBeGreaterThan(Date.now() + 29 * DAY_MS);
});

it("never brings back an expired session", async () => {
  const expiresAt = await sessionEndingIn("renew-expired", -1);
  const response = await visit("/host", "renew-expired");
  expect(response.status).toBe(302);
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(await expiryOf("renew-expired")).toBe(expiresAt);
});

it("signs out for good, without sending the session cookie back", async () => {
  await sessionEndingIn("renew-out", 3);
  const response = await visit("/logout", "renew-out", "POST");
  expect(response.headers.get("set-cookie")).toBe("session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax");
  expect(await expiryOf("renew-out")).toBeNull();
});

it("sets no cookie for a visitor with no session", async () => {
  const response = await exports.default.fetch(`${ORIGIN}/login`);
  expect(response.headers.get("set-cookie")).toBeNull();
});

it("still answers the host when the session can't be extended, and logs why", async () => {
  const expiresAt = await sessionEndingIn("renew-broken", 3);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const db = {
    prepare: (sql: string) => {
      if (sql.startsWith("UPDATE sessions SET expires_at")) throw new Error("database is busy");
      return env.DB.prepare(sql);
    },
    batch: (statements: D1PreparedStatement[]) => env.DB.batch(statements),
  };
  const brokenEnv = { ...env, DB: db } as unknown as Env;
  const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

  const response = await worker.fetch(new Request(`${ORIGIN}/host`, { headers: { cookie: "session=renew-broken" } }), brokenEnv, ctx);

  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(await expiryOf("renew-broken")).toBe(expiresAt);
  expect(log).toHaveBeenCalledWith("Couldn't extend the host's session", expect.objectContaining({ message: "database is busy" }));
  log.mockRestore();
});
