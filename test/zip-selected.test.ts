import { createExecutionContext, env } from "cloudflare:test";
import { beforeAll, expect, it } from "vitest";
import { app } from "../src/index";

const TOKEN = "5a".repeat(16);
const photoId = (n: number): string => `0000000${n}-0000-4000-8000-000000000000`;

beforeAll(async () => {
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Zip', '2026-06-01', ?, ?) RETURNING id")
    .bind(TOKEN, Date.now())
    .first<{ id: number }>();
  for (let n = 0; n < 8; n++) {
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, 'Ana', 'image/jpeg', ?, 1)").bind(photoId(n), event!.id, 1000 + n).run();
    await env.PHOTOS.put(`events/${event!.id}/${photoId(n)}/original`, new Uint8Array(100 + n));
  }
});

async function zip(query: string): Promise<{ length: string | null; bytes: number; lists: number }> {
  let lists = 0;
  const PHOTOS = new Proxy(env.PHOTOS, {
    get(target, property) {
      if (property === "list") lists += 1;
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const response = await app.fetch(new Request(`https://example.com/e/${TOKEN}/photos.zip${query}`), { ...env, PHOTOS }, createExecutionContext());
  const bytes = (await response.arrayBuffer()).byteLength;
  return { length: response.headers.get("content-length"), bytes, lists };
}

it("sizes a few selected photos without listing every file in the event", async () => {
  const { length, bytes, lists } = await zip(`?ids=${photoId(1)},${photoId(4)}`);
  expect(lists).toBe(0);
  expect(bytes).toBeGreaterThan(101 + 104);
  expect(length).toBe(String(bytes));
});

it("still sizes a bigger download exactly", async () => {
  const { length, bytes } = await zip("");
  expect(bytes).toBeGreaterThan(8 * 100);
  expect(length).toBe(String(bytes));
});
