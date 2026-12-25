import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runExpiry } from "../src/features/expiry";

const ORIGIN = "https://example.com";
const HOST = "dl-host@example.com";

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

async function makeEvent(host: string, share: string, photoId: string, marker: string) {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind(host, `Party ${marker}`, "2026-06-01", share, Date.now())
    .first<{ id: number }>();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(photoId, row!.id, marker, "image/jpeg", Date.now())
    .run();
  await env.PHOTOS.put(`events/${row!.id}/${photoId}/original`, `bytes-${marker}`);
  return row!.id;
}

const pressButton = (id: number, cookie: string) =>
  exports.default.fetch(`${ORIGIN}/host/events/${id}/download-link`, { method: "POST", headers: { cookie }, redirect: "manual" });

function mockEmail() {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
}

function sentMail(spy: ReturnType<typeof mockEmail>) {
  const body = JSON.parse(String(spy.mock.calls[0]![1]!.body));
  return { to: body.to as string, link: /http:\/\/localhost:8787\/\S+\.zip/.exec(body.text)![0] };
}

afterEach(() => vi.restoreAllMocks());

describe("emailing the download link", () => {
  it("emails the host a link that downloads only this event's photos", async () => {
    const cookie = await signIn(HOST);
    const id = await makeEvent(HOST, "d1".repeat(16), "d1d1d1d1-0000-0000-0000-000000000001", "alpha");
    await makeEvent("other-host@example.com", "d2".repeat(16), "d2d2d2d2-0000-0000-0000-000000000002", "bravo");
    const spy = mockEmail();
    const pressed = await pressButton(id, cookie);
    expect(pressed.status).toBe(303);
    expect(pressed.headers.get("location")).toBe(`/host/events/${id}`);
    const mail = sentMail(spy);
    expect(mail.to).toBe(HOST);
    expect(spy).toHaveBeenCalledTimes(1);

    const zip = await exports.default.fetch(mail.link, { redirect: "manual" });
    expect(zip.status).toBe(200);
    expect(zip.headers.get("content-type")).toBe("application/zip");
    const text = await zip.text();
    expect(text).toContain("bytes-alpha");
    expect(text).not.toContain("bytes-bravo");
  });

  it("is laid out like the other emails: the event's name with no line above it, a Download a zip button and the link in the plain text", async () => {
    const cookie = await signIn("dl-layout@example.com");
    const id = await makeEvent("dl-layout@example.com", "d6".repeat(16), "d6d6d6d6-0000-0000-0000-000000000006", "foxtrot");
    const spy = mockEmail();
    await pressButton(id, cookie);
    const body = JSON.parse(String(spy.mock.calls[0]![1]!.body));
    const link = sentMail(spy).link;
    expect(body.html).not.toContain("#1f4fd8");
    expect(body.html).toContain('border-radius:3px;"><tr><td style="padding:24px 24px 0 24px;');
    expect(body.html).toContain("Party foxtrot");
    expect(body.html).toMatch(new RegExp(`<a href="${link}"[^>]*>Download a zip</a>`));
    expect(body.text).toContain(link);
    expect(body.text).toContain('Download every photo from "Party foxtrot" as a zip:');
    expect(body.text).toContain("Anyone with the link can download the photos, so keep it to yourself.");
    expect(body.text).toContain("or until you revoke the event’s link, set a password or make it invite-only.");
  });

  it("can be pressed again and gives the same working link", async () => {
    const cookie = await signIn("dl-again@example.com");
    const id = await makeEvent("dl-again@example.com", "d3".repeat(16), "d3d3d3d3-0000-0000-0000-000000000003", "charlie");
    const spy = mockEmail();
    await pressButton(id, cookie);
    await pressButton(id, cookie);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(spy.mock.calls[1]![1]!.body)).text).toContain(sentMail(spy).link);
  });

  it("is shown on the event page", async () => {
    const cookie = await signIn("dl-page@example.com");
    const id = await makeEvent("dl-page@example.com", "d4".repeat(16), "d4d4d4d4-0000-0000-0000-000000000004", "delta");
    const page = await exports.default.fetch(`${ORIGIN}/e/${"d4".repeat(16)}`, { headers: { cookie } });
    expect(await page.text()).toContain(`action="/host/events/${id}/download-link"`);
  });

  it("stops working once the event is expired and deleted", async () => {
    const cookie = await signIn("dl-gone@example.com");
    const id = await makeEvent("dl-gone@example.com", "d5".repeat(16), "d5d5d5d5-0000-0000-0000-000000000005", "echo");
    const spy = mockEmail();
    await pressButton(id, cookie);
    const { link } = sentMail(spy);
    expect((await exports.default.fetch(link)).status).toBe(200);

    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, id).run();
    expect((await exports.default.fetch(link)).status).toBe(404);
    await runExpiry(env);
    expect((await exports.default.fetch(link)).status).toBe(404);
  });

  it("does not work for an unknown token", async () => {
    expect((await exports.default.fetch(`${ORIGIN}/download/${"0".repeat(32)}.zip`)).status).toBe(404);  });
});
