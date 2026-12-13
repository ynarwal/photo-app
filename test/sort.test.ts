import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";

async function setup(token: string) {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("h@example.com", "Party", "2026-06-01", token, Date.now())
    .run();
  const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>();
  const add = async (id: string, guest: string, at: number, likes: number) => {
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, 'image/jpeg', ?)")
      .bind(id, event!.id, guest, at)
      .run();
    for (let i = 0; i < likes; i++) {
      await env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES (?, ?, ?)").bind(id, `fan${i}`, at).run();
    }
  };
  await add(`${token[0]}-a`, "Ann", 1000, 1);
  await add(`${token[0]}-b`, "Bob", 2000, 3);
  await add(`${token[0]}-c`, "Ann", 3000, 0);
}

async function ids(token: string, query: string) {
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}${query}`, { headers: { cookie: "guest_name=Zoe" } });
  const page = await res.text();
  return [...page.matchAll(/photos\/\d-([a-c])\/thumb/g)].map((m) => `p-${m[1]}`);
}

describe("sort and filter", () => {
  it("sorts newest, oldest and most liked", async () => {
    const token = "9".repeat(32);
    await setup(token);
    expect(await ids(token, "")).toEqual(["p-c", "p-b", "p-a"]);
    expect(await ids(token, "?sort=newest")).toEqual(["p-c", "p-b", "p-a"]);
    expect(await ids(token, "?sort=oldest")).toEqual(["p-a", "p-b", "p-c"]);
    expect(await ids(token, "?sort=liked")).toEqual(["p-b", "p-a", "p-c"]);
    expect(await ids(token, "?sort=bogus")).toEqual(["p-c", "p-b", "p-a"]);
  });

  it("filters by uploader and lists uploaders", async () => {
    const token = "8".repeat(32);
    await setup(token);
    expect(await ids(token, "?by=Ann")).toEqual(["p-c", "p-a"]);
    expect(await ids(token, "?by=Ann&sort=oldest")).toEqual(["p-a", "p-c"]);
    expect(await ids(token, "?by=Nobody")).toEqual([]);
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}?by=Bob`, { headers: { cookie: "guest_name=Zoe" } });
    const page = await res.text();
    expect(page).toMatch(/value="Ann"> Ann\s*<span class="choice-count">2<\/span>/);
    expect(page).toMatch(/value="Bob" checked> Bob\s*<span class="choice-count">1<\/span>/);
  });
});
