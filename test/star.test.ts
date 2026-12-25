import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function setup(token: string) {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(`s-${token}`), "host@example.com", Date.now() + 3600_000)
    .run();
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
  return { id: ((await res.json()) as { id: string }).id, host: `session=s-${token}` };
}

const star = (token: string, id: string, method: string, cookie: string) =>
  exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/star`, { method, headers: { cookie } });

const page = async (token: string, cookie: string) =>
  (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie } })).text();

describe("highlights", () => {
  it("lets only the host star a photo", async () => {
    const token = "b1".repeat(16);
    const { id, host } = await setup(token);
    expect((await star(token, id, "POST", "guest_name=Ann")).status).toBe(403);
    expect((await star(token, id, "POST", "session=nope")).status).toBe(403);
    const row = () => env.DB.prepare("SELECT starred_at FROM photos WHERE id = ?").bind(id).first<{ starred_at: number | null }>();
    expect((await row())!.starred_at).toBeNull();
    expect((await star(token, id, "POST", host)).status).toBe(200);
    expect((await row())!.starred_at).not.toBeNull();
    expect((await star(token, id, "DELETE", "guest_name=Ann")).status).toBe(403);
    expect((await row())!.starred_at).not.toBeNull();
    expect((await star(token, id, "DELETE", host)).status).toBe(200);
    expect((await row())!.starred_at).toBeNull();
  });

  it("404s for a photo in another event", async () => {
    const token = "b2".repeat(16);
    const { id, host } = await setup(token);
    const other = "b3".repeat(16);
    await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind("host@example.com", "Other", "2026-06-01", other, Date.now())
      .run();
    expect((await star(other, id, "POST", host)).status).toBe(404);
  });

  it("shows the Highlights tab only when something is starred, and star buttons only to the host", async () => {
    const token = "b4".repeat(16);
    const { id, host } = await setup(token);
    expect(await page(token, "guest_name=Bob")).not.toContain('data-album="starred"');
    await star(token, id, "POST", host);
    const guest = await page(token, "guest_name=Bob");
    expect(guest).toContain('data-album="starred" aria-pressed="false">Highlights');
    expect(guest).toContain('data-starred="1"');
    expect(guest).not.toContain('<button type="button" class="star"');
    expect(guest).not.toContain('id="star-full"');
    const hostPage = await page(token, `${host}; guest_name=Host`);
    expect(hostPage).toContain('<button type="button" class="star" aria-pressed="true"');
    expect(hostPage).toContain('id="star-full"');
    expect(hostPage).toContain('id="star-full" class="pill star" aria-pressed="false" aria-label="Highlight"');
    expect(hostPage).toContain("picked by the host");
    expect(guest).not.toContain('aria-label="Highlight"');
  });
});
