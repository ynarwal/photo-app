import { env } from "cloudflare:test";
import { expect, it } from "vitest";
import { challengesStatement, guestChallenges } from "../src/features/challenges/queries";

const PHOTOS = 200;
const CHALLENGES = 10;

async function addEvent(challenges: number): Promise<number> {
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Big', '2026-06-01', ?, 1) RETURNING id")
    .bind(crypto.randomUUID())
    .first<{ id: number }>();
  const albums = await env.DB.batch<{ id: number }>(
    Array.from({ length: CHALLENGES }, (_, n) =>
      env.DB.prepare("INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (?, ?, 1, ?) RETURNING id").bind(event!.id, `Album ${n}`, n < challenges ? n + 1 : null),
    ),
  );
  await env.DB.batch(
    Array.from({ length: PHOTOS }, (_, n) =>
      env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved, guest_id, album_id) VALUES (?, ?, 'Ana', 'image/jpeg', 1, 1, ?, ?)")
        .bind(crypto.randomUUID(), event!.id, n === 0 ? "zoe" : "ana", albums[n % CHALLENGES]!.results[0]!.id),
    ),
  );
  return event!.id;
}

it("counts every challenge's photos without rereading the event for each one", async () => {
  const eventId = await addEvent(CHALLENGES);
  const result = await challengesStatement(env, eventId, "zoe", true).all();
  const challenges = guestChallenges(result);
  expect(challenges.map(({ photos }) => photos)).toEqual(Array(CHALLENGES).fill(PHOTOS / CHALLENGES));
  expect(challenges.filter(({ done }) => done === 1).map(({ name }) => name)).toEqual(["Album 0"]);
  expect(result.meta.rows_read).toBeLessThan((PHOTOS * CHALLENGES) / 2);
});

it("reads no photos when the event has no challenges", async () => {
  const eventId = await addEvent(0);
  const result = await challengesStatement(env, eventId, "zoe", true).all();
  expect(result.results).toEqual([]);
  expect(result.meta.rows_read).toBeLessThan(PHOTOS / 2);
});
