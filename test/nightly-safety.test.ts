import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runExpiry, runHostSummaries, runRecaps } from "../src/index";
import { SHARE_ORIGIN } from "../src/core/html";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-06-10");
const R2_LIST_LIMIT = 1000;
// Writing and deleting over a thousand files takes half a second on a laptop and over five on a busy CI runner.
const THOUSAND_FILES_TIMEOUT_MS = 30_000;

beforeEach(async () => {
  await env.DB.batch(["likes", "comments", "photo_uploaders", "photo_reports", "digest_subscribers", "photos", "events"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
});
afterEach(() => vi.restoreAllMocks());

// Long enough ago that the event may expire around NOW.
const EXPIRING_DATE = "2026-05-01";

type Settings = { id: number; expiresAt?: number; eventDate?: string };

async function makeEvent({ id, expiresAt = NOW + 60 * DAY, eventDate = "2026-06-09" }: Settings): Promise<void> {
  await env.DB.prepare("INSERT INTO events (id, host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, 'host@example.com', 'Party', ?, ?, ?, ?)")
    .bind(id, eventDate, String(id).padStart(32, "0"), NOW - 20 * DAY, expiresAt)
    .run();
}

async function addPhoto(eventId: number, { guestId = "g1", approved = 1, starred = false } = {}): Promise<string> {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, approved, starred_at) VALUES (?, ?, 'Ann', ?, 'image/jpeg', ?, ?, ?)")
    .bind(id, eventId, guestId, NOW - DAY, approved, starred ? NOW - DAY : null)
    .run();
  return id;
}

async function addActivity(photoId: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES (?, 'Bo', 1)").bind(photoId),
    env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (?, 'Bo', 'Hi', 1)").bind(photoId),
    env.DB.prepare("INSERT INTO photo_uploaders (photo_id, guest_id) VALUES (?, 'g2')").bind(photoId),
    env.DB.prepare("INSERT INTO photo_reports (photo_id, guest_id, created_at) VALUES (?, 'g2', 1)").bind(photoId),
  ]);
}

async function activityOn(photoId: string): Promise<number[]> {
  const counts = await env.DB.batch<{ n: number }>(["likes", "comments", "photo_uploaders", "photo_reports"].map((table) => env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE photo_id = ?`).bind(photoId)));
  return counts.map((count) => count.results[0]!.n);
}

async function fileCount(eventId: number): Promise<number> {
  let count = 0;
  let cursor: string | undefined;
  do {
    const page: R2Objects = await env.PHOTOS.list({ prefix: `events/${eventId}/`, ...(cursor ? { cursor } : {}) });
    count += page.objects.length;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return count;
}

async function addFiles(eventId: number, count: number): Promise<void> {
  const keys = Array.from({ length: count }, (_, i) => `events/${eventId}/photo-${i}/thumb`);
  for (let i = 0; i < keys.length; i += 100) await Promise.all(keys.slice(i, i + 100).map((key) => env.PHOTOS.put(key, "x")));
}

type Mail = { to: string; subject: string; text: string; html: string; headers?: Record<string, string> };

function catchEmails(status = 200): Mail[] {
  const mails: Mail[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    mails.push(JSON.parse(String(init?.body)) as Mail);
    return new Response("{}", { status });
  });
  return mails;
}

describe("deleting an expired event", () => {
  it("leaves every other event's photos and rows alone, even one whose id starts with the same digits", async () => {
    catchEmails();
    await makeEvent({ id: 7, expiresAt: NOW - DAY, eventDate: EXPIRING_DATE });
    await makeEvent({ id: 70 });
    const [expired, live] = [await addPhoto(7), await addPhoto(70)];
    await addActivity(expired);
    await addActivity(live);
    await addFiles(7, 3);
    await addFiles(70, 3);

    await runExpiry(env, NOW);

    expect(await fileCount(7)).toBe(0);
    expect(await activityOn(expired)).toEqual([0, 0, 0, 0]);
    expect(await fileCount(70)).toBe(3);
    expect(await activityOn(live)).toEqual([1, 1, 1, 1]);
    const left = await env.DB.prepare("SELECT id FROM events").all<{ id: number }>();
    expect(left.results).toEqual([{ id: 70 }]);
  });

  it("deletes every file when there are more than one listing returns, and still only that event's", async () => {
    catchEmails();
    await makeEvent({ id: 8, expiresAt: NOW - DAY, eventDate: EXPIRING_DATE });
    await makeEvent({ id: 80 });
    await addFiles(8, R2_LIST_LIMIT + 1);
    await addFiles(80, 3);
    await runExpiry(env, NOW);
    expect(await fileCount(8)).toBe(0);
    expect(await fileCount(80)).toBe(3);
  }, THOUSAND_FILES_TIMEOUT_MS);

  it("keeps the last hour's sign-in attempts, so waiting for the nightly job doesn't reset the limit", async () => {
    const minute = 60_000;
    await env.DB.batch([NOW - 59 * minute, NOW - 61 * minute].map((at) => env.DB.prepare("INSERT INTO login_attempts (ip, attempted_at) VALUES ('1.2.3.4', ?)").bind(at)));
    await runExpiry(env, NOW);
    const left = await env.DB.prepare("SELECT attempted_at FROM login_attempts").all();
    expect(left.results).toEqual([{ attempted_at: NOW - 59 * minute }]);
  });
});

describe("the expiry warning", () => {
  it.each([
    { daysLeft: 1, words: "expires in 1 day, on" },
    { daysLeft: 5, words: "expires in 5 days, on" },
  ])("says how many days are left: $daysLeft", async ({ daysLeft, words }) => {
    const mails = catchEmails();
    await makeEvent({ id: 9, expiresAt: NOW + daysLeft * DAY, eventDate: EXPIRING_DATE });
    await runExpiry(env, NOW);
    expect(mails[0]!.text).toContain(words);
    expect(mails[0]!.text).toContain("You can extend it once by another 30 days.");
    expect(mails[0]!.subject).toMatch(/^Deleted on \S.*: Party$/);
  });

  it("writes the deletion day the way the app does, in the subject, preheader and body", async () => {
    const mails = catchEmails();
    await makeEvent({ id: 9, expiresAt: NOW + 5 * DAY, eventDate: EXPIRING_DATE });
    await runExpiry(env, NOW);
    expect(mails[0]!.subject).toBe("Deleted on Mon 15 Jun: Party");
    expect(mails[0]!.text).toContain("expires in 5 days, on Mon 15 Jun.");
    expect(mails[0]!.html).toContain("before Mon 15 Jun");
    expect(mails[0]!.html).not.toContain("2026-06-15");
  });

  it("sends the extend button to the event's host page", async () => {
    const mails = catchEmails();
    await makeEvent({ id: 9, expiresAt: NOW + 5 * DAY, eventDate: EXPIRING_DATE });
    await runExpiry(env, NOW);
    expect(mails[0]!.html).toContain(`href="${SHARE_ORIGIN}/host/events/9"`);
    expect(mails[0]!.html).not.toContain(`href="${SHARE_ORIGIN}/host"`);
  });

  it("makes the night's run fail when one can't be recorded, so someone hears about it", async () => {
    catchEmails();
    vi.spyOn(console, "error").mockImplementation(() => {});
    await makeEvent({ id: 9, expiresAt: NOW + DAY, eventDate: EXPIRING_DATE });
    const db = {
      batch: (statements: D1PreparedStatement[]) => env.DB.batch(statements),
      prepare: (sql: string) => {
        if (sql.startsWith("UPDATE events SET warned")) throw new Error("D1 is down");
        return env.DB.prepare(sql);
      },
    } as unknown as D1Database;
    await expect(runExpiry({ ...env, DB: db }, NOW)).rejects.toThrow("expiry: 2 failed");
  });
});

describe("the recap", () => {
  const AFTER_RECAP = NOW + 5 * DAY;

  async function makeSubscribedEvent(starred: boolean): Promise<void> {
    await makeEvent({ id: 10 });
    await addPhoto(10, { starred });
    await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (10, 'guest@example.com', ?, 0, 0)").bind("a".repeat(32)).run();
  }

  it("isn't sent when the host picked no highlights", async () => {
    const mails = catchEmails();
    await makeSubscribedEvent(false);
    await runRecaps(env, AFTER_RECAP);
    expect(mails).toEqual([]);
  });

  it("names the event and lets the mail app unsubscribe in one click", async () => {
    const mails = catchEmails();
    await makeSubscribedEvent(true);
    await runRecaps(env, AFTER_RECAP);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.subject).toBe("Highlights from Party");
    expect(mails[0]!.text).toContain('The host picked the highlights from "Party".');
    expect(mails[0]!.headers).toEqual({ "List-Unsubscribe": `<http://localhost:8787/unsubscribe/${"a".repeat(32)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
  });

  it("is sent again the next night when the email fails", async () => {
    await makeSubscribedEvent(true);
    vi.spyOn(console, "error").mockImplementation(() => {});
    catchEmails(500);
    await runRecaps(env, AFTER_RECAP);
    const mails = catchEmails();
    await runRecaps(env, AFTER_RECAP + DAY);
    expect(mails).toHaveLength(1);
  });
});

describe("the morning-after summary", () => {
  const SUMMARY_DUE = NOW + DAY / 2;

  it("counts one guest and one waiting photo in the singular", async () => {
    const mails = catchEmails();
    await makeEvent({ id: 11 });
    await addPhoto(11);
    await addPhoto(11, { approved: 0 });
    await runHostSummaries(env, SUMMARY_DUE);
    expect(mails[0]!.subject).toMatch(/ from 1 guest at Party$/);
    expect(mails[0]!.text).toContain("1 photo is waiting for your approval.");
  });

  it("counts several in the plural, and leaves the waiting line out when nothing waits", async () => {
    const mails = catchEmails();
    await makeEvent({ id: 11 });
    await addPhoto(11);
    await addPhoto(11, { guestId: "g2" });
    await runHostSummaries(env, SUMMARY_DUE);
    expect(mails[0]!.subject).toBe("2 photos from 2 guests at Party");
    expect(mails[0]!.text).not.toContain("waiting");
  });

  it("is sent again the next night when the email fails", async () => {
    await makeEvent({ id: 11 });
    await addPhoto(11);
    vi.spyOn(console, "error").mockImplementation(() => {});
    catchEmails(500);
    await runHostSummaries(env, SUMMARY_DUE);
    const mails = catchEmails();
    await runHostSummaries(env, SUMMARY_DUE + DAY);
    expect(mails).toHaveLength(1);
  });
});
