import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { signedGuestCookie } from "./guest-cookie";
import { imageOfSize } from "./fake-images";

const ORIGIN = "https://example.com";
const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

async function setup(token: string) {
  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind("host@example.com", "Party", "2026-06-01", token, Date.now())
    .run();
  const body = new FormData();
  body.append("original", jpeg(7));
  body.append("thumb", jpeg(3));
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, {
    method: "POST",
    body,
    headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(token, crypto.randomUUID())}` },
  });
  return ((await res.json()) as { id: string }).id;
}

// Each name is one guest here, with the identity cookie the event page gives every guest.
async function guestCookies(token: string, name: string): Promise<string> {
  const id = `00000000-0000-4000-8000-${name.replace(/[^a-z]/gi, "").split("").map((c) => c.charCodeAt(0).toString(16)).join("").padStart(12, "0").slice(-12)}`;
  return `guest_name=${name}; ${await signedGuestCookie(token, id)}`;
}

const like = async (token: string, id: string, method: string, guest = "Bob") =>
  exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/like`, {
    method,
    headers: { cookie: await guestCookies(token, guest) },
  });

const page = async (token: string, guest: string) =>
  (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: await guestCookies(token, guest) } })).text();

describe("likes", () => {
  it("counts one like per guest and lets them unlike", async () => {
    const token = "a1".repeat(16);
    const id = await setup(token);
    expect(await (await like(token, id, "POST")).json()).toEqual({ liked: true, count: 1 });
    expect(await (await like(token, id, "POST")).json()).toEqual({ liked: true, count: 1 });
    expect(await (await like(token, id, "POST", "Cy")).json()).toEqual({ liked: true, count: 2 });
    expect(await (await like(token, id, "DELETE")).json()).toEqual({ liked: false, count: 1 });
  });

  it("shows the count and whether this guest liked", async () => {
    const token = "a2".repeat(16);
    const id = await setup(token);
    await like(token, id, "POST");
    expect(await page(token, "Bob")).toContain('aria-pressed="true" aria-label="Like photo by Ann, 1 like"><svg');
    expect(await page(token, "Bob")).toContain('<span class="n">1</span>');
    expect(await page(token, "Dee")).toContain('aria-pressed="false" aria-label="Like photo by Ann, 1 like"><svg');
  });

  it("needs a name, a real photo and the right event", async () => {
    const token = "a3".repeat(16);
    const other = "a5".repeat(16);
    const id = await setup(token);
    const anon = await exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/like`, { method: "POST" });
    expect(anon.status).toBe(403);
    expect((await like(token, "00000000-0000-0000-0000-000000000000", "POST")).status).toBe(404);
    await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind("host@example.com", "Other", "2026-06-01", other, Date.now())
      .run();
    expect((await like(other, id, "POST")).status).toBe(404);
  });

  it("lists first names of who liked, newest first, for people in the event only", async () => {
    const token = "a6".repeat(16);
    const other = "a7".repeat(16);
    const id = await setup(token);
    await like(token, id, "POST", "Ann Lee");
    await like(token, id, "POST", "Bob");
    await like(token, id, "POST", "Cy Young");
    const url = `${ORIGIN}/e/${token}/photos/${id}/like`;
    const res = await exports.default.fetch(url, { headers: { cookie: "guest_name=Dee" } });
    expect(await res.json()).toEqual({ names: ["Cy", "Bob", "Ann"] });
    await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind("host@example.com", "Other", "2026-06-01", other, Date.now())
      .run();
    const outsider = await exports.default.fetch(`${ORIGIN}/e/${other}/photos/${id}/like`, { headers: { cookie: "guest_name=Dee" } });
    expect(outsider.status).toBe(404);
  });

  it("deletes likes with the photo", async () => {
    const token = "a4".repeat(16);
    const id = await setup(token);
    await like(token, id, "POST");
    await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(id).run();
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM likes WHERE photo_id = ?").bind(id).first<{ n: number }>();
    expect(left!.n).toBe(0);
  });
});
