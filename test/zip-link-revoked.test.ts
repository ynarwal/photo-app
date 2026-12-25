import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { hashToken } from "../src/core/host-session";

const ORIGIN = "https://example.com";
const HOST = "zip-revoke@example.com";
const COOKIE = "session=zip-revoke-session";

async function makeEvent(): Promise<{ id: number; token: string }> {
  const token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Zip party', '2026-06-01', ?, ?) RETURNING id")
    .bind(HOST, token, Date.now())
    .first<{ id: number }>();
  const photo = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', 1)").bind(photo, row!.id).run();
  await env.PHOTOS.put(`events/${row!.id}/${photo}/original`, "original");
  return { id: row!.id, token };
}

const hostPost = (path: string, fields: Record<string, string> = {}) =>
  exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", headers: { cookie: COOKIE }, body: new URLSearchParams(fields), redirect: "manual" });

async function emailedZipPath(eventId: number): Promise<string> {
  const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
  expect((await hostPost(`/host/events/${eventId}/download-link`)).status).toBe(303);
  const mail = JSON.parse(String(spy.mock.calls[0]![1]!.body));
  spy.mockRestore();
  return /\/download\/[0-9a-f]{32}\.zip/.exec(mail.text)![0];
}

async function statusOf(path: string): Promise<number> {
  const res = await exports.default.fetch(`${ORIGIN}${path}`);
  await res.body?.cancel();
  return res.status;
}

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken("zip-revoke-session"), HOST, Date.now() + 3600_000).run();
});
afterEach(() => vi.restoreAllMocks());

describe("the emailed zip link", () => {
  it("stops working when the host revokes the event's link, and the next email has a new one", async () => {
    const { id } = await makeEvent();
    const old = await emailedZipPath(id);
    expect(await statusOf(old)).toBe(200);
    expect((await hostPost(`/host/events/${id}/revoke`)).status).toBe(303);
    expect(await statusOf(old)).toBe(404);
    const fresh = await emailedZipPath(id);
    expect(fresh).not.toBe(old);
    expect(await statusOf(fresh)).toBe(200);
    expect(await statusOf(old)).toBe(404);
  });

  it("stops working when the host sets or changes a password, and keeps working when they remove it", async () => {
    const { id } = await makeEvent();
    const first = await emailedZipPath(id);
    expect((await hostPost(`/host/events/${id}/password`, { protect: "1", password: "first-secret" })).status).toBe(303);
    expect(await statusOf(first)).toBe(404);
    const second = await emailedZipPath(id);
    expect((await hostPost(`/host/events/${id}/password`, { protect: "1", password: "second-secret" })).status).toBe(303);
    expect(await statusOf(second)).toBe(404);
    const third = await emailedZipPath(id);
    expect((await hostPost(`/host/events/${id}/password`, {})).status).toBe(303);
    expect(await statusOf(third)).toBe(200);
  });

  it("stops working when the host turns invite-only on, and keeps working when they turn it off", async () => {
    const { id } = await makeEvent();
    const first = await emailedZipPath(id);
    expect((await hostPost(`/host/events/${id}/invite-only`, { invite_only: "1" })).status).toBe(303);
    expect(await statusOf(first)).toBe(404);
    const second = await emailedZipPath(id);
    expect((await hostPost(`/host/events/${id}/invite-only`, {})).status).toBe(303);
    expect(await statusOf(second)).toBe(200);
  });
});

describe("a zip link a guest opened from the event page", () => {
  it("stops working when the host revokes the event's link", async () => {
    const { id, token } = await makeEvent();
    const made = await exports.default.fetch(`${ORIGIN}/e/${token}/zip-link`, { method: "POST", headers: { cookie: "guest_name=Ann" }, body: new URLSearchParams() });
    const path = await made.text();
    expect(path).toMatch(/^\/download\/[0-9a-f]{32}\.zip$/);
    expect(await statusOf(path)).toBe(200);
    expect((await hostPost(`/host/events/${id}/revoke`)).status).toBe(303);
    expect(await statusOf(path)).toBe(404);
  });
});
