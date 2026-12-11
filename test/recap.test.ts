import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runExpiry, runRecaps } from "../src/index";

const DAY = 24 * 60 * 60 * 1000;
const EVENT_DATE = "2026-06-01";
const AFTER_RECAP = Date.parse(EVENT_DATE) + 4 * DAY;
const BEFORE_RECAP = Date.parse(EVENT_DATE) + 2 * DAY;

afterEach(() => vi.restoreAllMocks());
beforeEach(async () => {
  await env.DB.prepare("DELETE FROM digest_subscribers").run();
});

async function makeEvent(token: string, expiresAt = AFTER_RECAP + 30 * DAY, password = false) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, password_hash) VALUES ('h@example.com', 'Party', ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(EVENT_DATE, token, AFTER_RECAP - 50 * DAY, expiresAt, password ? "x" : null)
    .first<{ id: number }>();
  return row!.id;
}

async function addPhoto(eventId: number, starred: boolean) {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, starred_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?)")
    .bind(id, eventId, AFTER_RECAP, starred ? AFTER_RECAP : null)
    .run();
  return id;
}

async function subscribe(eventId: number, email: string) {
  await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, ?, ?, 0, 0)")
    .bind(eventId, email, crypto.randomUUID().replaceAll("-", ""))
    .run();
}

const mockEmail = () => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
const body = (sent: ReturnType<typeof mockEmail>, i = 0) => JSON.parse(String((sent.mock.calls[i]![1] as RequestInit).body));

describe("post-event recap", () => {
  it("sends one recap with starred photos and links, and nothing on a second run", async () => {
    const token = "r1".repeat(16);
    const id = await makeEvent(token);
    const star = await addPhoto(id, true);
    const plain = await addPhoto(id, false);
    await subscribe(id, "g@example.com");
    const sent = mockEmail();
    await runRecaps(env, AFTER_RECAP);
    expect(sent).toHaveBeenCalledTimes(1);
    const mail = body(sent);
    expect(mail.to).toBe("g@example.com");
    expect(mail.html).toContain(`/e/${token}/photos/${star}/thumb`);
    expect(mail.html).not.toContain(plain);
    expect(mail.text).toContain(`/e/${token}`);
    expect(mail.text).toContain("/login");
    const html: string = mail.html;
    const ownEventLink = html.indexOf('href="https://photos.ynarwal.com/login"');
    expect(ownEventLink).toBeGreaterThan(html.indexOf(`/photos/${star}/thumb`));
    expect(ownEventLink).toBeGreaterThan(html.indexOf(`href="https://photos.ynarwal.com/e/${token}"`));
    expect(ownEventLink).toBeLessThan(html.indexOf("/unsubscribe/"));
    expect(mail.text).toContain("/unsubscribe/");
    await runRecaps(env, AFTER_RECAP + DAY);
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it("sends nothing before the recap date, to unsubscribed guests, or for expired events", async () => {
    const early = await makeEvent("r2".repeat(16));
    await addPhoto(early, true);
    await subscribe(early, "a@example.com");
    const sent = mockEmail();
    await runRecaps(env, BEFORE_RECAP);
    expect(sent).not.toHaveBeenCalled();

    await env.DB.prepare("DELETE FROM digest_subscribers").run();
    await runRecaps(env, AFTER_RECAP);
    expect(sent).not.toHaveBeenCalled();

    const expired = await makeEvent("r3".repeat(16), AFTER_RECAP - 1000);
    await addPhoto(expired, true);
    await subscribe(expired, "b@example.com");
    await runRecaps(env, AFTER_RECAP);
    expect(sent).not.toHaveBeenCalled();
    await runExpiry(env, AFTER_RECAP);
  });

  it("leaves thumbnails out for password-protected events", async () => {
    const id = await makeEvent("r4".repeat(16), undefined, true);
    const star = await addPhoto(id, true);
    await subscribe(id, "g@example.com");
    const sent = mockEmail();
    await runRecaps(env, AFTER_RECAP);
    expect(body(sent).html).not.toContain(star);
  });
});
