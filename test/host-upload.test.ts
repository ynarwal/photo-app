import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageOfSize } from "./fake-images";

const ORIGIN = "https://example.com";
const TOKEN = "e".repeat(32);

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

let uploadCount = 0;
function upload(cookie: string) {
  const body = new FormData();
  body.append("original", new File([imageOfSize("image/jpeg", 10 + ++uploadCount)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  return exports.default.fetch(`${ORIGIN}/e/${TOKEN}/photos`, { method: "POST", body, headers: { cookie } });
}

const open = (cookie: string) => exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: { cookie } });

async function storedName(response: Response) {
  const { id } = (await response.json()) as { id: string };
  const row = await env.DB.prepare("SELECT guest_name FROM photos WHERE id = ?").bind(id).first<{ guest_name: string }>();
  return row!.guest_name;
}

describe("host on their own event", () => {
  it("skips the name prompt and uploads as Host", async () => {
    await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind("owner@example.com", "Party", "2026-06-01", TOKEN, Date.now())
      .run();
    const owner = await signIn("owner@example.com", "tok-owner-up");
    const other = await signIn("other@example.com", "tok-other-up");

    const page = await open(owner);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('aria-label="Change your name, now Host"');

    const response = await upload(owner);
    expect(response.status).toBe(201);
    expect(await storedName(response)).toBe("Host");

    expect(await (await open(other)).text()).not.toContain('aria-label="Change your name, now');
    expect((await upload(other)).status).toBe(403);

    expect(await storedName(await upload(`${owner}; guest_name=Sam`))).toBe("Sam");
  });
});
