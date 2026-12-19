import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { findEvent } from "../src/core/queries";
import type { EventPageParts, EventPageViewer } from "../src/core/feature";
import { isRevealed, parseReveal } from "../src/core/reveal";
import { raw, safeHtml } from "../src/core/html";
import { challenges } from "../src/features/challenges";
import { guestEvent } from "../src/features/event-page/routes";
import { expiry } from "../src/features/expiry";
import { guestbook } from "../src/features/guestbook";
import { logo } from "../src/features/logo";
import { reveal } from "../src/features/reveal";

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

async function viewerOf(token: string, isHost: boolean): Promise<EventPageViewer> {
  const event = (await findEvent(token, env))!;
  return { event, isHost, guestId: GUEST_ID, seesEveryone: isHost, revealed: isRevealed(parseReveal(event)), hasName: true };
}

async function renderSpots(parts: EventPageParts, token: string, isHost: boolean) {
  const load = parts.load!(env, await viewerOf(token, isHost));
  if (!load) return { logo: undefined, tab: undefined, strip: undefined };
  const [result] = await env.DB.batch([load.statement]);
  const spots = load.render(result!);
  const text = (spot: unknown) => (spot === undefined ? undefined : String(spot));
  return { logo: text(spots.logo), tab: text(spots.tab), strip: text(spots.strip) };
}

async function setReveal(eventId: number, mode: string, at: number | null) {
  await env.DB.prepare("UPDATE events SET reveal_mode = ?, reveal_at = ? WHERE id = ?").bind(mode, at, eventId).run();
}

async function addPhoto(eventId: number, guestId: string) {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, approved) VALUES (?, ?, 'Ann', ?, 'image/jpeg', 1, 1)")
    .bind(crypto.randomUUID(), eventId, guestId)
    .run();
}

const OTHER_GUEST = "99999999-2222-3333-4444-555555555555";
const LATER = Date.now() + 86_400_000;

describe("guest event page parts", () => {
  it("lets challenges add their strip and its styles, from a statement in the page's batch", async () => {
    const { id, token } = await makeEvent("free", false);
    const cake = await addChallenge(id, "The cake", 1);
    await addChallenge(id, "Someone laughing", 2);
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, album_id, approved) VALUES (?, ?, 'Ann', ?, 'image/jpeg', 1, ?, 1)")
      .bind(crypto.randomUUID(), id, GUEST_ID, cake)
      .run();

    const spots = await renderSpots(challenges.eventPage!, token, false);

    expect(challenges.eventPage!.cssBeforeStylesheet).toContain("#challenges");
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

  it("lets reveal add its band as a strip, with its own count of other guests' photos, until the reveal", async () => {
    const timed = await makeEvent("guests_50", false);
    await setReveal(timed.id, "at", LATER);
    await addPhoto(timed.id, OTHER_GUEST);
    await addPhoto(timed.id, GUEST_ID);

    const guest = await renderSpots(reveal.eventPage!, timed.token, false);
    const host = await renderSpots(reveal.eventPage!, timed.token, true);

    expect(reveal.eventPage!.cssAfterStylesheet).toContain(".event > main > #reveal");
    expect(guest.strip).toContain('<section id="reveal" aria-label="When photos appear">');
    expect(guest.strip).toContain("You’ll see your own here until then. 1 photo from other guests so far.");
    expect(host.strip).toContain("Guests see each other’s photos");
    expect(host.strip).toContain("Until then each guest sees only their own.");
  });

  it("tells a just-me guest the host keeps the photos, and leaves the band out once revealed", async () => {
    const justMe = await makeEvent("guests_50", true);
    await setReveal(justMe.id, "never", null);
    const now = await makeEvent("guests_50", false);
    const passed = await makeEvent("guests_50", false);
    await setReveal(passed.id, "at", Date.now() - 1000);

    expect((await renderSpots(reveal.eventPage!, justMe.token, false)).strip).toContain("The host is keeping these photos private.");
    expect((await renderSpots(reveal.eventPage!, justMe.token, true)).strip).toContain("Only you see everyone’s photos.");
    expect((await renderSpots(reveal.eventPage!, now.token, false)).strip).toBeUndefined();
    expect((await renderSpots(reveal.eventPage!, passed.token, true)).strip).toBeUndefined();
  });

  it("adds no statement for a reveal that has happened, or for a free event's logo", async () => {
    const free = await makeEvent("free", false);
    const passed = await makeEvent("guests_50", false);
    await setReveal(passed.id, "at", Date.now() - 1000);
    const waiting = await makeEvent("guests_50", false);
    await setReveal(waiting.id, "at", LATER);

    expect(reveal.eventPage!.load!(env, await viewerOf(free.token, false))).toBeNull();
    expect(reveal.eventPage!.load!(env, await viewerOf(passed.token, true))).toBeNull();
    expect(reveal.eventPage!.load!(env, { ...(await viewerOf(waiting.token, false)), revealed: true })).toBeNull();
    expect(reveal.eventPage!.load!(env, await viewerOf(waiting.token, false))).not.toBeNull();
    expect(logo.eventPage!.load!(env, await viewerOf(free.token, false))).toBeNull();
    expect(logo.eventPage!.load!(env, await viewerOf(passed.token, false))).not.toBeNull();
  });

  it("lets the logo feature put the event's logo in the band", async () => {
    const withLogo = await makeEvent("guests_50", false);
    await env.DB.prepare("UPDATE events SET logo = 'abc123' WHERE id = ?").bind(withLogo.id).run();
    const without = await makeEvent("guests_50", false);

    const spots = await renderSpots(logo.eventPage!, withLogo.token, false);

    expect(logo.eventPage!.cssAfterStylesheet).toContain("body.event #top .band-logo");
    expect(spots.logo).toBe(`<img class="band-logo" src="/e/${withLogo.token}/logo/abc123" alt=""/>`);
    expect(spots.strip).toBeUndefined();
    expect((await renderSpots(logo.eventPage!, without.token, true)).logo).toBeUndefined();
  });
});

describe("the guest event page with parts", () => {
  const PART: EventPageParts = {
    cssBeforeStylesheet: "#part-before { color: red; }",
    cssAfterStylesheet: "#part-after { color: blue; }",
    load: () => ({
      statement: env.DB.prepare("SELECT 1 AS one"),
      render: () => ({ logo: raw(safeHtml`<i id="part-logo"></i>`), strip: raw(safeHtml`<i id="part-strip"></i>`) }),
    }),
  };

  async function page(token: string, parts: EventPageParts[]) {
    const request = new Request(`https://example.com/e/${token}`, { headers: { cookie: "guest_name=Zoe" } });
    return (await guestEvent(request, env, token, false, parts)).text();
  }

  async function batchSizes(token: string, parts: EventPageParts[]) {
    const sizes: number[] = [];
    const db = new Proxy(env.DB, {
      get(target, property) {
        if (property === "batch") {
          return (statements: D1PreparedStatement[]) => {
            sizes.push(statements.length);
            return target.batch(statements);
          };
        }
        const value = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const request = new Request(`https://example.com/e/${token}`, { headers: { cookie: "guest_name=Zoe" } });
    await (await guestEvent(request, { ...env, DB: db }, token, false, parts)).text();
    return sizes;
  }

  it("adds the logo and reveal statements to the page's one batch only when they have something to show", async () => {
    const plain = await makeEvent("free", false);
    const full = await makeEvent("guests_50", false);
    await setReveal(full.id, "at", LATER);
    const parts = [logo, reveal].flatMap((feature) => feature.eventPage ?? []);

    const [pageOnly] = await batchSizes(plain.token, []);

    expect(await batchSizes(plain.token, parts)).toEqual([pageOnly]);
    expect(await batchSizes(full.token, parts)).toEqual([pageOnly! + 2]);
  });

  it("puts each part's styles before or after the stylesheet, and its logo first in the band", async () => {
    const { token } = await makeEvent("free", false);

    const html = await page(token, [PART]);
    const stylesheet = html.indexOf('<link rel="stylesheet"');

    expect(html.indexOf("#part-before { color: red; }")).toBeGreaterThan(0);
    expect(html.indexOf("#part-before { color: red; }")).toBeLessThan(stylesheet);
    expect(html.indexOf("#part-after { color: blue; }")).toBeGreaterThan(stylesheet);
    expect(html.indexOf("#part-after { color: blue; }")).toBeLessThan(html.indexOf("</head>"));
    expect(html).toContain('<header id="top" class="has-logo"><i id="part-logo"></i><h1');
  });

  it("shows no logo or reveal band of its own, even for an event with both, when no part adds them", async () => {
    const { id, token } = await makeEvent("guests_50", false);
    await env.DB.prepare("UPDATE events SET logo = 'abc123' WHERE id = ?").bind(id).run();
    await setReveal(id, "at", LATER);

    const html = await page(token, [{ cssBeforeStylesheet: "#part-before { color: red; }" }]);

    expect(html).toContain('<header id="top"><h1');
    expect(html).not.toContain("band-logo");
    expect(html).not.toContain('id="reveal"');
  });

  it("shows the expiry sheet after the Your name sheet only when the expiry part is given", async () => {
    const { id, token } = await makeEvent("free", false);
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() + 3 * 86_400_000, id).run();

    const withPart = await page(token, [expiry.eventPage!]);
    const withoutPart = await page(token, []);

    expect(withPart).toContain('id="expiry-sheet"');
    expect(withPart.indexOf('id="me-sheet"')).toBeLessThan(withPart.indexOf('id="expiry-sheet"'));
    expect(withPart.indexOf('id="expiry-sheet"')).toBeLessThan(withPart.indexOf('id="download-sheet"'));
    expect(withoutPart).not.toContain('id="expiry-sheet"');
  });

  it("shows the challenges strip, then the reveal band, with the logo in the band, from the real parts", async () => {
    const { id, token } = await makeEvent("guests_50", false);
    await env.DB.prepare("UPDATE events SET logo = 'abc123' WHERE id = ?").bind(id).run();
    await setReveal(id, "at", LATER);
    await addChallenge(id, "The cake", 1);

    const html = await page(token, [challenges, logo, reveal].flatMap((feature) => feature.eventPage ?? []));
    const stylesheet = html.indexOf('<link rel="stylesheet"');

    expect(html).toContain(`<header id="top" class="has-logo"><img class="band-logo" src="/e/${token}/logo/abc123" alt=""><h1`);
    expect(html.indexOf('<section id="challenges"')).toBeGreaterThan(0);
    expect(html.indexOf('<section id="challenges"')).toBeLessThan(html.indexOf('<section id="reveal"'));
    expect(html.indexOf(".event > main > #reveal")).toBeGreaterThan(stylesheet);
    expect(html.indexOf("body.event #top .band-logo")).toBeGreaterThan(stylesheet);
  });
});
