import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runHostSummaries } from "../src/index";

const DAY = 24 * 60 * 60 * 1000;
const EVENT_DATE = "2026-06-01";
const MORNING_AFTER = Date.parse(EVENT_DATE) + 1.5 * DAY;

afterEach(() => vi.restoreAllMocks());

async function makeEvent(token: string, opts: { createdAt?: number; expiresAt?: number; date?: string } = {}) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('h@example.com', 'Party', ?, ?, ?, ?) RETURNING id",
  )
    .bind(opts.date ?? EVENT_DATE, token, opts.createdAt ?? MORNING_AFTER - 30 * DAY, opts.expiresAt ?? MORNING_AFTER + 30 * DAY)
    .first<{ id: number }>();
  return row!.id;
}

async function addPhoto(eventId: number, guestId: string, approved = 1) {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, approved) VALUES (?, ?, 'Ann', ?, 'image/jpeg', ?, ?)")
    .bind(crypto.randomUUID(), eventId, guestId, MORNING_AFTER - DAY, approved)
    .run();
}

const mockEmail = () => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
const body = (sent: ReturnType<typeof mockEmail>, i = 0) => JSON.parse(String((sent.mock.calls[i]![1] as RequestInit).body));

describe("host summary email", () => {
  it("sends one email with counts and links, and nothing on a second run", async () => {
    const id = await makeEvent("s1".repeat(16));
    await addPhoto(id, "g1");
    await addPhoto(id, "g1");
    await addPhoto(id, "g2");
    await addPhoto(id, "g2", 0);
    const sent = mockEmail();
    await runHostSummaries(env, MORNING_AFTER);
    const mail = body(sent);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(mail.to).toBe("h@example.com");
    expect(mail.text).toContain("4 photos came in from 2 guests");
    expect(mail.text).toContain("1 photo is waiting");
    expect(mail.text).toContain(`/host/events/${id}`);
    expect(mail.text).toMatch(/\/download\/[0-9a-f]+\.zip/);
    await runHostSummaries(env, MORNING_AFTER + DAY);
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it("skips events with no photos, expired, not yet past, or created after their date", async () => {
    await makeEvent("s2".repeat(16));
    const expired = await makeEvent("s3".repeat(16), { expiresAt: MORNING_AFTER - 1000 });
    await addPhoto(expired, "g1");
    const early = await makeEvent("s4".repeat(16));
    await addPhoto(early, "g1");
    const late = await makeEvent("s5".repeat(16), { createdAt: MORNING_AFTER + 1000 });
    await addPhoto(late, "g1");
    const sent = mockEmail();
    await runHostSummaries(env, MORNING_AFTER - 1000);
    const afterDate = vi.mocked(sent).mock.calls.length;
    expect(afterDate).toBe(0);
    await runHostSummaries(env, MORNING_AFTER);
    const recipients = sent.mock.calls.map((_, i) => body(sent, i).text as string);
    expect(recipients).toHaveLength(1);
    expect(recipients[0]).toContain(`/host/events/${early}`);
  });

  it("waits for the nightly run on the second night, so it never arrives on the evening of the event in the Americas", async () => {
    const id = await makeEvent("s6".repeat(16));
    await addPhoto(id, "g1");
    const sent = mockEmail();
    const firstNightlyRun = Date.parse(`${EVENT_DATE}T03:00:00Z`) + DAY;
    await runHostSummaries(env, firstNightlyRun);
    expect(sent).not.toHaveBeenCalled();
    await runHostSummaries(env, firstNightlyRun + DAY);
    expect(sent).toHaveBeenCalledTimes(1);
  });
});
