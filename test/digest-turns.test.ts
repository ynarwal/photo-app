import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runDigests } from "../src/index";
import { dueDigests } from "../src/features/expiry/queries";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-06-10");

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM digest_subscribers").run();
});
afterEach(() => vi.restoreAllMocks());

async function makeEventWithSubscriber(email: string): Promise<number> {
  const id = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('h@example.com', 'Party', '2026-06-01', ?, ?, ?) RETURNING id")
    .bind(crypto.randomUUID().replaceAll("-", ""), NOW - 10 * DAY, NOW + 60 * DAY)
    .first<number>("id");
  await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, guest_id, token, created_at, last_sent_at) VALUES (?, ?, 'me', ?, ?, ?)")
    .bind(id, email, crypto.randomUUID().replaceAll("-", ""), NOW - 2 * DAY, NOW - 2 * DAY)
    .run();
  return id!;
}

async function addPhoto(eventId: number, at: number, { guest = "someone-else", approved = 1 } = {}): Promise<void> {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id, approved) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?, ?)")
    .bind(crypto.randomUUID(), eventId, at, guest, approved)
    .run();
}

// Runs one night on which only the first email gets through, and says who it went to.
async function nightWithRoomForOne(now: number): Promise<string> {
  const tried: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    tried.push(JSON.parse(String(init?.body)).to);
    if (tried.length > 1) throw new Error("Too many subrequests.");
    return new Response("{}");
  });
  await expect(runDigests(env, now)).rejects.toThrow("digests: 1 failed");
  return tried[0]!;
}

describe("whose digest goes out first", () => {
  it("is the guest who went without when the last night ran out of room", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const events = [await makeEventWithSubscriber("first@example.com"), await makeEventWithSubscriber("second@example.com")];
    const got: string[] = [];
    for (const night of [NOW, NOW + DAY]) {
      for (const id of events) await addPhoto(id, night - 1000);
      got.push(await nightWithRoomForOne(night));
    }
    expect(got).toEqual(["first@example.com", "second@example.com"]);
  });

  it("is never a guest with nothing new to see", async () => {
    const quiet = await makeEventWithSubscriber("quiet@example.com");
    await addPhoto(quiet, NOW - 5 * DAY);
    await addPhoto(quiet, NOW - DAY, { guest: "me" });
    await addPhoto(quiet, NOW - DAY, { approved: 0 });
    const busy = await makeEventWithSubscriber("busy@example.com");
    await addPhoto(busy, NOW - DAY);
    expect((await dueDigests(env, NOW)).map((sub) => sub.email)).toEqual(["busy@example.com"]);
  });
});
