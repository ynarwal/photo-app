import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { ownedEvent } from "../src/core/host-session";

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

async function makeEvent(host: string, token: string) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(host, "Owned party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

function request(id: number, method: string, cookie?: string) {
  return new Request(`${ORIGIN}/host/events/${id}/faces`, { method, headers: cookie ? { cookie } : {} });
}

describe("ownedEvent", () => {
  it("sends a visitor with no session to sign in, or 404s a page", async () => {
    const id = await makeEvent("owner-a@example.com", "e1".repeat(16));
    const posted = await ownedEvent(request(id, "POST"), env, String(id));
    expect(posted).toBeInstanceOf(Response);
    expect((posted as Response).status).toBe(302);
    expect((posted as Response).headers.get("location")).toBe(`${ORIGIN}/login`);
    const page = await ownedEvent(request(id, "GET"), env, String(id));
    expect((page as Response).status).toBe(404);
  });

  it("gives 404 for another host's event", async () => {
    const id = await makeEvent("owner-b@example.com", "e2".repeat(16));
    const other = await signIn("someone-else@example.com", "tok-owned-1");
    const result = await ownedEvent(request(id, "POST", other), env, String(id));
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(404);
  });

  it("gives the host their own event", async () => {
    const id = await makeEvent("owner-c@example.com", "e3".repeat(16));
    const cookie = await signIn("owner-c@example.com", "tok-owned-2");
    const result = await ownedEvent(request(id, "POST", cookie), env, String(id));
    expect(result).not.toBeInstanceOf(Response);
    expect(result).toMatchObject({ id, host_email: "owner-c@example.com", name: "Owned party", checklist_done: "" });
  });
});
