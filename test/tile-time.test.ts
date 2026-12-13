import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "f".repeat(32);

it("tiles show the taken time when known and the upload time otherwise", async () => {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Party', '2026-06-01', ?, ?)")
    .bind(TOKEN, Date.now())
    .run();
  const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>();
  const insert = "INSERT INTO photos (id, event_id, guest_name, content_type, created_at, taken_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?)";
  await env.DB.prepare(insert).bind("taken-photo", event!.id, 5000, 1234).run();
  await env.DB.prepare(insert).bind("untimed-photo", event!.id, 6000, null).run();

  const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}?fragment=1`, { headers: { cookie: "guest_name=Zoe" } });
  const body = await res.text();

  const takenTile = body.match(/<button[^>]*data-id="taken-photo"[^>]*>/)![0];
  const untimedTile = body.match(/<button[^>]*data-id="untimed-photo"[^>]*>/)![0];
  expect(takenTile).toContain('data-taken="1234"');
  expect(untimedTile).not.toContain("data-taken");
});

it("tiles keep the upload time in data-at so day dividers follow the sort order", async () => {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h2@example.com', 'Party', '2026-06-01', ?, ?)")
    .bind("a".repeat(32), Date.now())
    .run();
  const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind("a".repeat(32)).first<{ id: number }>();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, taken_at) VALUES ('old-shot', ?, 'Ann', 'image/jpeg', 5000, 1234)").bind(event!.id).run();

  const res = await exports.default.fetch(`${ORIGIN}/e/${"a".repeat(32)}?fragment=1`, { headers: { cookie: "guest_name=Zoe" } });
  const body = await res.text();

  expect(body.match(/<button[^>]*data-id="old-shot"[^>]*>/)![0]).toContain('data-at="5000"');
});

it("the slideshow list keeps at as the upload time and adds taken when known", async () => {
  const token = "b".repeat(32);
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h3@example.com', 'Party', '2026-06-01', ?, ?) RETURNING id")
    .bind(token, Date.now())
    .first<{ id: number }>();
  const insert = "INSERT INTO photos (id, event_id, guest_name, content_type, created_at, taken_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?)";
  await env.DB.prepare(insert).bind("show-taken", event!.id, 5000, 1234).run();
  await env.DB.prepare(insert).bind("show-untimed", event!.id, 6000, null).run();

  const res = await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow/photos`);
  const body = (await res.json()) as { photos: Record<string, unknown>[] };

  expect(body.photos.find((p) => p.id === "show-taken")).toMatchObject({ at: 5000, taken: 1234 });
  const untimed = body.photos.find((p) => p.id === "show-untimed")!;
  expect(untimed).toMatchObject({ at: 6000 });
  expect(untimed).not.toHaveProperty("taken");
});
