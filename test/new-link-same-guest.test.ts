import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const NAME = "guest_name=Ann";

async function makeEvent(token: string): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('new-link@example.com', 'New link', '2026-06-01', ?, ?, 'free') RETURNING id")
    .bind(token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

async function open(token: string, cookies: string[], query = "") {
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}${query}`, { headers: { cookie: [NAME, ...cookies].join("; ") } });
  expect(res.status).toBe(200);
  const set = res.headers.getSetCookie();
  return { set, cookies: set.map((cookie) => cookie.split(";")[0]!) };
}

const idIn = (cookies: string[], name: string) => cookies.find((cookie) => cookie.startsWith(`${name}=`))?.split("=")[1]?.split(".")[0];

async function upload(token: string, cookies: string[], marker: number): Promise<string> {
  const image = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, marker, 0xff, 0xd9]);
  const form = new FormData();
  for (const field of ["original", "display", "thumb"]) form.append(field, new File([image], `${field}.jpg`, { type: "image/jpeg" }));
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", headers: { cookie: [NAME, ...cookies].join("; ") }, body: form });
  expect(res.status, await res.clone().text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

describe("a guest who opens the host's new link", () => {
  it("is the same guest, so they count once and can delete the photo they added before", async () => {
    const [oldToken, newToken] = ["c1".repeat(16), "c2".repeat(16)];
    const eventId = await makeEvent(oldToken);
    const first = await open(oldToken, []);
    const oldPhoto = await upload(oldToken, first.cookies, 1);
    await env.DB.prepare("UPDATE events SET share_token = ? WHERE id = ?").bind(newToken, eventId).run();

    const kept = first.set.filter((cookie) => !cookie.includes(`Path=/e/${oldToken}`)).map((cookie) => cookie.split(";")[0]!);
    const second = await open(newToken, kept);
    expect(idIn(second.cookies, `guest_id_${newToken}`)).toBe(idIn(first.cookies, `guest_id_${oldToken}`));

    const cookies = [...kept, ...second.cookies];
    await upload(newToken, cookies, 2);
    expect(await env.DB.prepare("SELECT COUNT(DISTINCT guest_id) AS n FROM photos WHERE event_id = ?").bind(eventId).first("n")).toBe(1);
    const deleted = await exports.default.fetch(`${ORIGIN}/e/${newToken}/photos/${oldPhoto}/delete`, { method: "POST", headers: { cookie: [NAME, ...cookies].join("; ") } });
    expect(deleted.ok).toBe(true);
  });

  it("keeps the id a phone already had before the event cookie existed", async () => {
    const token = "c3".repeat(16);
    const eventId = await makeEvent(token);
    const id = crypto.randomUUID();
    const { cookies } = await open(token, [`guest_id_${token}=${id}`]);
    expect(cookies).toEqual([await signedGuestCookie(token, id), `guest_event_${eventId}=${id}`, NAME]);
  });

  it("is never taken for a guest of another event", async () => {
    const [here, there] = ["c4".repeat(16), "c5".repeat(16)];
    await makeEvent(here);
    await makeEvent(there);
    const first = await open(here, []);
    const other = await open(there, first.cookies);
    expect(idIn(other.cookies, `guest_id_${there}`)).not.toBe(idIn(first.cookies, `guest_id_${here}`));
  });
});
