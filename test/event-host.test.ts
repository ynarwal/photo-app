import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { eventHost } from "../src/core/host-session";

const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });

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

function request(cookie?: string) {
  return new Request("https://example.com/e/x", { headers: cookie ? { cookie } : {} });
}

const EVENT = { id: 42, host_email: "host-eh@example.com", site_id: null };

describe("eventHost", () => {
  it("gives no proof to a visitor who isn't signed in", async () => {
    expect(await eventHost(request(), env, EVENT)).toBeNull();
  });

  it("gives no proof to another host", async () => {
    const cookie = await signIn("other-eh@example.com", "tok-event-host-1");
    expect(await eventHost(request(cookie), env, EVENT)).toBeNull();
  });

  it("gives this event's host a proof for this event", async () => {
    const cookie = await signIn("host-eh@example.com", "tok-event-host-2");
    expect(await eventHost(request(cookie), env, EVENT)).toEqual({ role: "host", eventId: 42 });
  });

  it("is the only code that compares the session with host_email", () => {
    const comparing = Object.entries(SOURCE_FILES)
      .filter(([, source]) => /(===|!==)\s*\w+(\.\w+)*\.host_email|host_email\s*(===|!==)/.test(source))
      .map(([path]) => path);
    expect(comparing).toEqual(["../src/core/host-session.ts"]);
  });
});
