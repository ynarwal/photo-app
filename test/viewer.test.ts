import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const jpeg = (size: number) => new File([new Uint8Array(size)], "a.jpg", { type: "image/jpeg" });

async function addEvent(token: string) {
  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind("h@example.com", "Party", "2026-06-01", token, Date.now())
    .run();
}

async function upload(token: string, name: string) {
  const body = new FormData();
  body.append("original", jpeg(7));
  body.append("thumb", jpeg(3));
  const response = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, {
    method: "POST",
    body,
    headers: { cookie: `guest_name=${name}` },
  });
  return ((await response.json()) as { id: string }).id;
}

describe("full size view", () => {
  it("marks thumbnails for the viewer and offers download", async () => {
    const token = "6".repeat(32);
    await addEvent(token);
    const id = await upload(token, "Ann");
    const response = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Zoe" } });
    const page = await response.text();
    expect(page).toContain(`data-id="${id}"`);
    expect(page).toContain('id="viewer"');
    expect(page).toContain("?download=1");
  });

  it("downloads the original with a filename, only for a valid token", async () => {
    const token = "7".repeat(32);
    await addEvent(token);
    const id = await upload(token, "Ann");
    const response = await exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/original?download=1`);
    expect(response.headers.get("content-disposition")).toBe(`attachment; filename="party-ann-${id.slice(0, 8)}.jpg"`);
    expect((await response.arrayBuffer()).byteLength).toBe(7);
    const plain = await exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/original`);
    expect(plain.headers.get("content-disposition")).toBeNull();
    const wrong = await exports.default.fetch(`${ORIGIN}/e/${"8".repeat(32)}/photos/${id}/original?download=1`);
    expect(wrong.status).toBe(404);
  });
});
