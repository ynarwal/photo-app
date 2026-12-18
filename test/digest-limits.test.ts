import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

const TOKEN = "d9".repeat(16);
const MAX_SUBSCRIBERS = 200;
let eventId: number;

beforeAll(async () => {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Digest', '2026-06-01', ?, ?) RETURNING id")
    .bind(TOKEN, Date.now())
    .first<{ id: number }>();
  eventId = row!.id;
});

const send = (body: string) => exports.default.fetch(`https://example.com/e/${TOKEN}/digest`, { method: "POST", body });

async function addSubscribers(from: number, to: number): Promise<void> {
  const insert = env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, ?, ?, 0, 0)");
  await env.DB.batch(Array.from({ length: to - from }, (_, i) => insert.bind(eventId, `guest${from + i}@example.com`, String(from + i).padStart(32, "0"))));
}

describe("asking for the photo digest", () => {
  it.each(["", "not json", "null", "3", '"guest@example.com"', "{}", '{"email":null}', '{"email":7}', '{"email":["a@example.com"]}'])("refuses a body without an email address: %s", async (body) => {
    const response = await send(body);
    expect(response.status).toBe(400);
    expect(await response.text()).toBe("Enter a valid email address.");
  });

  it("accepts an address of 254 characters with spaces around it, and refuses a longer one", async () => {
    const domain = "@example.com";
    const longest = "a".repeat(254 - domain.length) + domain;
    expect((await send(JSON.stringify({ email: ` ${longest} ` }))).status).toBe(204);
    expect((await send(JSON.stringify({ email: `a${longest}` }))).status).toBe(400);
  });

  it(`stops at ${MAX_SUBSCRIBERS} addresses for one event, so a script can't use it to send mail`, async () => {
    await env.DB.prepare("DELETE FROM digest_subscribers").run();
    await addSubscribers(0, MAX_SUBSCRIBERS - 1);
    expect((await send('{"email":"last@example.com"}')).status).toBe(204);
    const refused = await send('{"email":"late@example.com"}');
    expect(refused.status).toBe(429);
    expect(await refused.text()).toBe("Too many subscribers for this event.");
  });
});
