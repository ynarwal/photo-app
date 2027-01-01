import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runDigests, runExpiry, runHostSummaries, runRecaps } from "../src/index";

const DAY = 24 * 60 * 60 * 1000;
const EVENT_DATE = "2026-06-01";
const EXPIRES_AT = Date.parse("2026-08-01T12:00:00Z");
const SITE = "http://localhost:8787";
const SHARE_TOKEN = "ab".repeat(16);
const SUBSCRIBER_TOKEN = "cd".repeat(16);
const EVENT_LINK = `${SITE}/e/${SHARE_TOKEN}`;
const UNSUBSCRIBE = `Unsubscribe:\n${SITE}/unsubscribe/${SUBSCRIBER_TOKEN}`;

type Mail = { subject: string; text: string; html: string };
type Photo = { guest?: string; approved?: number; starredAt?: number };

afterEach(() => vi.restoreAllMocks());
beforeEach(async () => {
  await env.DB.batch(["digest_subscribers", "photos", "events"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
});

async function makeEvent(extended = 0, plan = "before_pricing"): Promise<number> {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, extended, plan) VALUES ('h@example.com', 'Party', ?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(EVENT_DATE, SHARE_TOKEN, Date.parse(EVENT_DATE) - 30 * DAY, EXPIRES_AT, extended, plan)
    .first<{ id: number }>();
  return row!.id;
}

async function addPhotos(eventId: number, photos: Photo[]): Promise<void> {
  for (const { guest = "g1", approved = 1, starredAt = null } of photos) {
    await env.DB.prepare(
      "INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, approved, starred_at) VALUES (?, ?, ?, ?, 'image/jpeg', ?, ?, ?)",
    )
      .bind(crypto.randomUUID(), eventId, guest, guest, Date.parse(EVENT_DATE), approved, starredAt)
      .run();
  }
}

async function subscribe(eventId: number): Promise<void> {
  await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, 'g@example.com', ?, 0, 0)")
    .bind(eventId, SUBSCRIBER_TOKEN)
    .run();
}

async function mailFrom(job: () => Promise<void>): Promise<Mail> {
  const sent = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
  await job();
  expect(sent).toHaveBeenCalledTimes(1);
  return JSON.parse(String((sent.mock.calls[0]![1] as RequestInit).body));
}

const inboxPreview = (mail: Mail) => /<div style="display:none[^>]*>([^<]*)<\/div>/.exec(mail.html)?.[1];
const linkLabels = (mail: Mail) => [...mail.html.matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((match) => match[1]);
const thumbCount = (mail: Mail) => mail.html.match(/\/thumb"/g)?.length ?? 0;
const withoutZipToken = (mail: Mail) => mail.text.replace(/\/download\/[0-9a-f]+\.zip/, "/download/TOKEN.zip");

describe("the email that an event is about to be deleted", () => {
  const warn = () => mailFrom(() => runExpiry(env, EXPIRES_AT - 30 * DAY));

  it("says when, and offers to extend or download", async () => {
    const id = await makeEvent(0, "guests_25");
    const mail = await warn();
    expect(mail.subject).toBe("Deleted on Sat 1 Aug: Party");
    expect(inboxPreview(mail)).toBe("Extend Party or download its photos before Sat 1 Aug");
    expect(linkLabels(mail)).toEqual(["Extend the event", "Download a zip"]);
    expect(withoutZipToken(mail)).toBe(
      [
        'Your event "Party" expires in 30 days, on Sat 1 Aug. After that the event and all its photos are deleted for good.',
        "You can extend it once by another 30 days.",
        `Extend the event:\n${SITE}/host/events/${id}`,
        `Or download every photo first:\n${SITE}/download/TOKEN.zip`,
      ].join("\n\n"),
    );
  });

  it("offers only the download once the event has been extended", async () => {
    await makeEvent(1, "guests_25");
    const mail = await warn();
    expect(inboxPreview(mail)).toBe("Download the photos from Party before Sat 1 Aug");
    expect(linkLabels(mail)).toEqual(["Download a zip"]);
    expect(withoutZipToken(mail)).toBe(
      [
        'Your event "Party" expires in 30 days, on Sat 1 Aug. After that the event and all its photos are deleted for good.',
        "You have already extended it, so download every photo you want to keep before then.",
        `Download a zip:\n${SITE}/download/TOKEN.zip`,
      ].join("\n\n"),
    );
  });
});

describe("the email about new photos", () => {
  const digest = () => mailFrom(() => runDigests(env, Date.parse(EVENT_DATE) + DAY));

  it.each([
    { photos: 1, line: "1 photo was added to", button: "See it", thumbs: 1 },
    { photos: 6, line: "6 photos were added to", button: "See them all", thumbs: 4 },
  ])("counts $photos and shows at most four", async ({ photos, line, button, thumbs }) => {
    const id = await makeEvent();
    await addPhotos(id, Array.from({ length: photos }, () => ({})));
    await subscribe(id);
    const mail = await digest();
    expect(inboxPreview(mail)).toBe(`${line} Party`);
    expect(mail.text).toBe([`${line} "Party".`, `${button}:\n${EVENT_LINK}`, UNSUBSCRIBE].join("\n\n"));
    expect(thumbCount(mail)).toBe(thumbs);
  });
});

it("the email about highlights links to the event and to making your own", async () => {
  const id = await makeEvent();
  await addPhotos(id, [{ starredAt: 1 }]);
  await subscribe(id);
  const mail = await mailFrom(() => runRecaps(env, Date.parse(EVENT_DATE) + 4 * DAY));
  expect(inboxPreview(mail)).toBe("The host picked the best photos from Party");
  expect(linkLabels(mail)).toEqual(["See the event", "Make your own event", "Unsubscribe"]);
  expect(mail.text).toBe(
    [
      'The host picked the highlights from "Party".',
      `See the event:\n${EVENT_LINK}`,
      `Want photos from your own event?\n${SITE}/host/new`,
      UNSUBSCRIBE,
    ].join("\n\n"),
  );
});

describe("the host's summary email", () => {
  it.each([
    { waiting: 0, lines: ['1 photo came in from 1 guest at "Party".'] },
    { waiting: 1, lines: ['2 photos came in from 1 guest at "Party".', "1 photo is waiting for your approval."] },
    { waiting: 2, lines: ['3 photos came in from 1 guest at "Party".', "2 photos are waiting for your approval."] },
  ])("says how many photos wait for approval: $waiting", async ({ waiting, lines }) => {
    const id = await makeEvent();
    await addPhotos(id, [{}, ...Array.from({ length: waiting }, () => ({ approved: 0 }))]);
    const mail = await mailFrom(() => runHostSummaries(env, Date.parse(EVENT_DATE) + 1.5 * DAY));
    expect(inboxPreview(mail)).toBe(lines[0]!.replaceAll('"', "").replace(" came in", "").replace(/\.$/, ""));
    expect(linkLabels(mail)).toEqual(["See the event", "Download a zip"]);
    expect(withoutZipToken(mail)).toBe(
      [...lines, `See the event:\n${SITE}/host/events/${id}`, `Or download every photo:\n${SITE}/download/TOKEN.zip`].join("\n\n"),
    );
  });
});

describe("when a nightly email can't be sent, the log says which one", () => {
  const JOBS = [
    { kind: "expiry-warning", item: "expiry warnings", job: "expiry", run: () => runExpiry(env, EXPIRES_AT - 7 * DAY) },
    { kind: "digest", item: "digests", job: "digests", run: () => runDigests(env, Date.parse(EVENT_DATE) + DAY) },
    { kind: "recap", item: "recaps", job: "recaps", run: () => runRecaps(env, Date.parse(EVENT_DATE) + 4 * DAY) },
    { kind: "host-summary", item: "host summaries", job: "host summaries", run: () => runHostSummaries(env, Date.parse(EVENT_DATE) + 1.5 * DAY) },
  ];

  it.each(JOBS)("$kind", async ({ kind, item, job, run }) => {
    const id = await makeEvent();
    await addPhotos(id, [{ starredAt: 1 }]);
    await subscribe(id);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("email is down"));
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(run()).rejects.toThrow(`${job}: 1 failed`);
    expect(errors.mock.calls.map(String)).toEqual([`email ${kind} failed: email is down`, `nightly ${item} item failed: email is down`]);
  });
});
