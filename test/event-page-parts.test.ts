import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { findEvent } from "../src/core/queries";
import type { EventPageParts } from "../src/core/feature";
import { challenges } from "../src/features/challenges";
import { guestbook } from "../src/features/guestbook";

const GUEST_ID = "11111111-2222-3333-4444-555555555555";

async function makeEvent(plan: string, justMe: boolean) {
  const token = crypto.randomUUID().replace(/-/g, "");
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, just_me) VALUES ('parts@example.com', 'Parts', '2026-06-01', ?, ?, ?, ?) RETURNING id",
  )
    .bind(token, Date.now(), plan, justMe ? 1 : 0)
    .first<{ id: number }>();
  return { id: row!.id, token };
}

async function addChallenge(eventId: number, name: string, position: number) {
  const row = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (?, ?, ?, ?) RETURNING id")
    .bind(eventId, name, Date.now(), position)
    .first<{ id: number }>();
  return row!.id;
}

async function renderSpots(parts: EventPageParts, token: string, isHost: boolean) {
  const event = await findEvent(token, env);
  const load = parts.load!(env, { event: event!, isHost, guestId: GUEST_ID, seesEveryone: isHost });
  const [result] = await env.DB.batch([load.statement]);
  const spots = load.render(result!);
  return { tab: spots.tab === undefined ? undefined : String(spots.tab), strip: spots.strip === undefined ? undefined : String(spots.strip) };
}

describe("guest event page parts", () => {
  it("lets challenges add their strip and its styles, from a statement in the page's batch", async () => {
    const { id, token } = await makeEvent("free", false);
    const cake = await addChallenge(id, "The cake", 1);
    await addChallenge(id, "Someone laughing", 2);
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, album_id, approved) VALUES (?, ?, 'Ann', ?, 'image/jpeg', 1, ?, 1)")
      .bind(crypto.randomUUID(), id, GUEST_ID, cake)
      .run();

    const spots = await renderSpots(challenges.eventPage!, token, false);

    expect(challenges.eventPage!.css).toContain("#challenges");
    expect(spots.tab).toBeUndefined();
    expect(spots.strip).toContain('<section id="challenges"');
    expect(spots.strip).toContain("1 of 2 done");
    expect(spots.strip).toContain(`class="challenge done" data-album="${cake}"`);
    expect(spots.strip!.indexOf("The cake")).toBeLessThan(spots.strip!.indexOf("Someone laughing"));
  });

  it("leaves the strip out with no challenges, or for a guest of a Just me event", async () => {
    const empty = await makeEvent("free", false);
    const justMe = await makeEvent("free", true);
    await addChallenge(justMe.id, "The cake", 1);

    expect((await renderSpots(challenges.eventPage!, empty.token, false)).strip).toBeUndefined();
    expect((await renderSpots(challenges.eventPage!, justMe.token, false)).strip).toBeUndefined();
    expect((await renderSpots(challenges.eventPage!, justMe.token, true)).strip).toContain('<section id="challenges"');
  });

  it("lets the guestbook add its tab with the message count, only on paid events that aren't just-me", async () => {
    const paid = await makeEvent("guests_50", false);
    const free = await makeEvent("free", false);
    const justMe = await makeEvent("guests_50", true);
    for (const event of [paid, free, justMe]) {
      await env.DB.prepare("INSERT INTO guestbook (id, event_id, guest_name, body, created_at) VALUES (?, ?, 'Ann', 'Hi', 1), (?, ?, 'Bo', 'Yo', 2)")
        .bind(crypto.randomUUID(), event.id, crypto.randomUUID(), event.id)
        .run();
    }

    const spots = await renderSpots(guestbook.eventPage!, paid.token, false);

    expect(spots.strip).toBeUndefined();
    expect(spots.tab).toContain('id="guestbook-tab"');
    expect(spots.tab).toContain('<span id="guestbook-tab-count" class="tab-count">2</span>');
    expect((await renderSpots(guestbook.eventPage!, free.token, false)).tab).toBeUndefined();
    expect((await renderSpots(guestbook.eventPage!, justMe.token, true)).tab).toBeUndefined();
  });
});
