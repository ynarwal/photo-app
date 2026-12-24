import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { HostEventPageParts } from "../src/core/feature";
import { findSignedInHost, type OwnedEvent } from "../src/core/queries";
import type { HostPage } from "../src/core/host-pages";
import type { Setting } from "../src/core/setting";
import { challenges } from "../src/features/challenges";
import { faces } from "../src/features/faces";
import { renderHostEventPage } from "../src/features/host-event-page/routes";
import { SettingRow } from "../src/features/host-event-page/setting-row";
import { invites } from "../src/features/invites";
import { messages } from "../src/features/messages";
import { photoReview } from "../src/features/photo-review";
import { PHOTO_LIMITS, UPGRADE_CSS, plans } from "../src/features/plans";
import { reveal } from "../src/features/reveal";

const HOST = "host-parts@example.com";
const SESSION_HASH = "host-parts-session";
const LATER = Date.now() + 86_400_000;
const PARTS = [invites, messages, challenges, reveal].flatMap((feature) => feature.hostEventPage ?? []);
const MAX_ROUND_TRIPS = 2;
const STATS_STATEMENTS = 5;

type EventOptions = { justMe?: boolean; inviteOnly?: boolean; revealAt?: number };

async function makeEvent(plan: string, options: EventOptions = {}): Promise<OwnedEvent> {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, just_me, invite_only, reveal_mode, reveal_at) VALUES (?, 'Parts', '2030-06-01', ?, ?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(HOST, crypto.randomUUID().replace(/-/g, ""), Date.now(), plan, options.justMe ? 1 : 0, options.inviteOnly ? 1 : 0, options.revealAt ? "at" : "now", options.revealAt ?? null)
    .first<{ id: number }>();
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(SESSION_HASH, HOST, LATER).run();
  const host = await findSignedInHost(env, SESSION_HASH, String(row!.id));
  if (!host?.event) throw new Error("The test event wasn't saved");
  return host.event;
}

async function addChallenge(eventId: number, name: string, position: number) {
  await env.DB.prepare("INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (?, ?, ?, ?)").bind(eventId, name, Date.now(), position).run();
}

async function invite(eventId: number, email: string, at: number) {
  await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, ?, ?, ?)").bind(eventId, email, crypto.randomUUID().replace(/-/g, ""), at).run();
}

async function addPhotos(eventId: number, count: number) {
  await env.DB.prepare(
    `WITH RECURSIVE seq(n) AS (SELECT 1 WHERE ?1 > 0 UNION ALL SELECT n + 1 FROM seq WHERE n < ?1)
      INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT lower(hex(randomblob(16))), ?2, 'Zoe', 'image/jpeg', 1 FROM seq`,
  )
    .bind(count, eventId)
    .run();
}

function rowOf(setting: Setting | null | undefined): string | undefined {
  return setting ? String(SettingRow({ setting })) : undefined;
}

async function renderSpots(parts: HostEventPageParts, event: OwnedEvent) {
  const load = parts.load!(env, event);
  if (!load) throw new Error("The part added no statement");
  const [result] = await env.DB.batch([load.statement]);
  const spots = load.render(result!);
  const text = (spot: unknown) => (spot === undefined ? undefined : String(spot));
  return { settingAfterWelcome: rowOf(spots.settingAfterWelcome), sheetAfterWelcome: text(spots.sheetAfterWelcome), joinSheetSection: text(spots.joinSheetSection) };
}

async function signIn(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST, Date.now() + 3600_000).run();
  return `session=${token}`;
}

function countRoundTrips(db: D1Database, counter: { trips: number; batches: number[] }): D1Database {
  const countedMethods = ["first", "all", "run", "raw"];
  const wrapStatement = (statement: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(statement, {
      get(target, property) {
        const value = Reflect.get(target, property);
        if (property === "bind") return (...args: unknown[]) => wrapStatement(target.bind(...args));
        if (typeof property === "string" && countedMethods.includes(property)) {
          return (...args: unknown[]) => {
            counter.trips += 1;
            return value.apply(target, args);
          };
        }
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  return new Proxy(db, {
    get(target, property) {
      if (property === "prepare") return (sql: string) => wrapStatement(target.prepare(sql));
      if (property === "batch") {
        return (statements: D1PreparedStatement[]) => {
          counter.trips += 1;
          counter.batches.push(statements.length);
          return target.batch(statements);
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

describe("host event page parts", () => {
  it("lets challenges add their row and sheet, in order, from a statement in the page's batch", async () => {
    const event = await makeEvent("free");
    await addChallenge(event.id, "The cake", 2);
    await addChallenge(event.id, "First dance", 1);

    const spots = await renderSpots(challenges.hostEventPage!, event);

    expect(challenges.hostEventPage!.css).toContain("#challenge-list li");
    expect(spots.settingAfterWelcome).toContain('<button type="button" class="secondary setting-row" data-sheet="challenges-sheet">');
    expect(spots.settingAfterWelcome).toContain('<span class="value">2</span>');
    expect(spots.sheetAfterWelcome).toContain('<dialog id="challenges-sheet" class="sheet" aria-labelledby="challenges-sheet-title">');
    expect(spots.sheetAfterWelcome!.indexOf("First dance")).toBeLessThan(spots.sheetAfterWelcome!.indexOf("The cake"));
    expect(spots.joinSheetSection).toBeUndefined();
  });

  it("shows None for an event with no challenges, and adds no statement for a Just me event", async () => {
    const empty = await makeEvent("guests_50");
    const justMe = await makeEvent("guests_50", { justMe: true });
    await addChallenge(justMe.id, "The cake", 1);

    expect((await renderSpots(challenges.hostEventPage!, empty)).settingAfterWelcome).toContain('<span class="value">None</span>');
    expect(challenges.hostEventPage!.load!(env, justMe)).toBeNull();
  });

  it("lets invites list the invited guests in the Who can join sheet, only for an invite-only event", async () => {
    const open = await makeEvent("guests_50");
    const closed = await makeEvent("guests_50", { inviteOnly: true });
    await invite(closed.id, "zed@example.com", 1);
    await invite(closed.id, "amy@example.com", 2);

    const spots = await renderSpots(invites.hostEventPage!, closed);

    expect(invites.hostEventPage!.load!(env, open)).toBeNull();
    expect(spots.joinSheetSection).toContain('class="invite-add"');
    expect(spots.joinSheetSection!.indexOf("zed@example.com")).toBeLessThan(spots.joinSheetSection!.indexOf("amy@example.com"));
    expect(spots.settingAfterWelcome).toBeUndefined();
  });

  it("lets reveal add its row and sheet after Who can join, only for an event with paid features", async () => {
    const paid = await makeEvent("guests_50", { revealAt: LATER });
    const beforePricing = await makeEvent("before_pricing");
    const free = await makeEvent("free", { revealAt: LATER });
    const part = reveal.hostEventPage!;

    expect(part.css).toContain("form.reveal fieldset.mode .reveal-time");
    expect(rowOf(part.settingAfterJoin!(paid))).toContain(`<span class="value"><time datetime="${new Date(LATER).toISOString()}" data-reveal-time="">`);
    expect(String(part.sheetAfterJoin!(paid))).toContain('<dialog id="reveal-sheet" class="sheet" aria-labelledby="reveal-sheet-title">');
    expect(rowOf(part.settingAfterJoin!(beforePricing))).toContain('<span class="value">Right away</span>');
    expect(String(part.sheetAfterJoin!(beforePricing))).toContain('<form method="post" action="/host/events/');
    expect(part.settingAfterJoin!(free)).toBeNull();
    expect(part.sheetAfterJoin!(free)).toBeNull();
  });

  it("lets faces add its row before Just me and its sheet before the Just me sheet, except for a Just me event", async () => {
    const event = await makeEvent("free");
    const justMe = await makeEvent("free", { justMe: true });
    const part = faces.hostEventPage!;
    const render = async (parts: HostEventPageParts[]) => (await renderHostEventPage(new Request(`https://example.com/host/events/${event.id}/settings`), env, event, parts, [], "settings")).text();

    expect(rowOf(part.settingBeforeJustMe!(event))).toContain('<span class="value">Off</span>');
    expect(String(part.sheetBeforeJustMe!(event))).toContain(`<form method="post" action="/host/events/${event.id}/faces" class="faces">`);
    expect(part.settingBeforeJustMe!(justMe)).toBeNull();
    expect(part.sheetBeforeJustMe!(justMe)).toBeNull();
    expect(await render(PARTS)).not.toContain("faces-sheet");
    const html = await render([...PARTS, part]);
    expect(html.indexOf('data-sheet="faces-sheet"')).toBeLessThan(html.indexOf('data-sheet="just-me-sheet"'));
    expect(html.indexOf('<dialog id="faces-sheet"')).toBeLessThan(html.indexOf('<dialog id="just-me-sheet"'));
    expect(html.indexOf('<dialog id="faces-sheet"')).toBeGreaterThan(0);
  });

  it("lets plans add the upgrade card and sheet, opening the sheet from the upgrade link and noting a payment back from Checkout", async () => {
    const free = await makeEvent("free");
    const top = await makeEvent("guests_500");
    const part = plans.hostEventPage!;
    const page = new URL(`https://example.com/host/events/${free.id}`);
    const upgradeLink = new URL(`https://example.com/host/events/${free.id}/upgrade`);
    const fromCheckout = new URL(`https://example.com/host/events/${free.id}?checkout=done`);

    expect(part.css).toBe(UPGRADE_CSS);
    expect(String(part.cardAfterChecklist!(free, page, undefined, 0))).toContain('<button type="button" class="secondary" id="upgrade" data-sheet="upgrade-sheet">');
    expect(String(part.cardAfterChecklist!(free, page, undefined, 0))).not.toContain('id="payment-confirming"');
    expect(String(part.cardAfterHeader!(free, fromCheckout, undefined, 0))).toContain('id="payment-confirming"');
    expect(String(part.sheet!(free, page, undefined))).toContain('<dialog id="upgrade-sheet" class="sheet" aria-labelledby="upgrade-title">');
    expect(String(part.sheet!(free, upgradeLink, undefined))).toContain('<dialog id="upgrade-sheet" class="sheet" aria-labelledby="upgrade-title" data-open-on-load="">');
    expect(part.cardAfterChecklist!(free, fromCheckout, undefined, 0)).toBeNull();
    expect(part.cardAfterHeader!(free, page, undefined, 0)).toBeNull();
    const topCard = String(part.cardAfterChecklist!(top, page, undefined, 0));
    expect(topCard).toContain("this is the biggest plan");
    expect(topCard).not.toContain("<button");
    expect(part.cardAfterChecklist!(await makeEvent("before_pricing"), page, undefined, 0)).toBeNull();
    expect(part.cardAfterHeader!(top, page, undefined, 0)).toBeNull();
    expect(part.cardAfterHeader!(free, page, undefined, 9)).toBeNull();
    expect(String(part.cardAfterHeader!(free, page, undefined, 10)), "a full event leads with the upgrade").toContain('id="upgrade"');
    expect(part.cardAfterChecklist!(free, page, undefined, 10)).toBeNull();
    expect(part.sheet!(top, page, undefined)).toBeNull();
  });

  it("lets plans offer a prepaid event above the prices, only below the pack's tier and only with one left", async () => {
    const free = await makeEvent("free");
    const part = plans.hostEventPage!;
    const page = new URL(`https://example.com/host/events/${free.id}`);
    expect(part.load!(env, await makeEvent("before_pricing"))).toBeNull();
    const biggest = part.load!(env, await makeEvent("guests_500"))!;
    const [biggestResult] = await env.DB.batch([biggest.statement]);
    expect(biggest.render(biggestResult!), "guests_500").toEqual({});
    const load = part.load!(env, free)!;
    const [without] = await env.DB.batch([load.statement]);
    expect(load.render(without!)).toEqual({});
    await env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_parts', 1, ?, 'guests_250', 0)").bind(free.host_email).run();
    const atPackTier = part.load!(env, await makeEvent("guests_250"))!;
    const [atPackTierResult] = await env.DB.batch([atPackTier.statement]);
    expect(atPackTier.render(atPackTierResult!), "guests_250").toEqual({});
    const [result] = await env.DB.batch([load.statement]);
    const sheet = String(part.sheet!(free, page, undefined, [load.render(result!)]));
    expect(sheet).toContain("Use your last prepaid event");
    expect(sheet.indexOf("Use your last prepaid event")).toBeLessThan(sheet.indexOf('class="tier"'));
  });

  it("lets plans tell the host near the top of the page when the event is full of photos, until there is room again", async () => {
    const free = await makeEvent("free");
    const top = await makeEvent("guests_500");
    const legacy = await makeEvent("before_pricing");
    const part = plans.hostEventPage!;
    const fullCard = async (event: OwnedEvent) => {
      const load = part.load!(env, event)!;
      const [result] = await env.DB.batch([load.statement]);
      const card = load.render(result!).cardAfterHeader;
      return card === undefined ? undefined : String(card);
    };

    await addPhotos(free.id, PHOTO_LIMITS.free - 1);
    expect(await fullCard(free), "one photo short of full").toBeUndefined();
    await addPhotos(free.id, 1);
    const freeCard = await fullCard(free);
    expect(freeCard).toContain("This event is full, so guests can’t add more photos.");
    expect(freeCard).toContain("It holds 2,000 photos.");
    expect(freeCard).toContain('id="photos-full-upgrade" data-sheet="upgrade-sheet"');
    await env.DB.prepare("DELETE FROM photos WHERE rowid = (SELECT MAX(rowid) FROM photos WHERE event_id = ?)").bind(free.id).run();
    expect(await fullCard(free), "deleting a photo makes room").toBeUndefined();

    await addPhotos(top.id, PHOTO_LIMITS.guests_500);
    const topCard = await fullCard(top);
    expect(topCard).toContain("It holds 50,000 photos.");
    expect(topCard).toContain("delete photos");
    expect(topCard).not.toContain("data-sheet");

    expect(part.load!(env, legacy), "events made before pricing have no limit").toBeNull();
  });

  it("puts the full-of-photos card after the page header, with an upgrade sheet for its button", async () => {
    const event = await makeEvent("free");
    await addPhotos(event.id, PHOTO_LIMITS.free);
    const cookie = await signIn("host-full-token");
    const html = await (await exports.default.fetch(`https://example.com/host/events/${event.id}`, { headers: { cookie } })).text();
    const header = html.indexOf('class="event-header"');
    const card = html.indexOf('id="photos-full"');
    expect(header).toBeGreaterThan(0);
    expect(card).toBeGreaterThan(header);
    expect(card).toBeLessThan(html.indexOf('id="share"'));
    expect(html).toContain('<dialog id="upgrade-sheet"');
  });

  it("lets plans turn the header's guest count into the plan line", async () => {
    const free = await makeEvent("free");
    const legacy = await makeEvent("before_pricing");
    const part = plans.hostEventPage!;

    expect(part.guestCountInHeader!(free, 3, "4 guests")).toBe("Free · 3 of 10 guests");
    expect(part.guestCountInHeader!(legacy, 3, "4 guests")).toBe("Made before pricing · 4 guests");
  });

  it("lets photo review list photos waiting, held and reported, each in order, from one statement in the page's batch", async () => {
    const event = await makeEvent("free");
    const empty = await makeEvent("free");
    await addPhoto(event.id, "waiting-2", "Bea", 20, { approved: 0 });
    await addPhoto(event.id, "waiting-1", "Al", 10, { approved: 0 });
    await addPhoto(event.id, "held-1", "Cy", 30, { held: 1 });
    await addPhoto(event.id, "reported-1", "Di", 5);
    await addPhoto(event.id, "reported-2", "Ed", 6);
    await report(event.id, "reported-2", 40);
    await report(event.id, "reported-1", 50);
    await report(event.id, "reported-1", 60);
    await report(event.id, "waiting-1", 70, 80);

    const spots = await renderReviewSpots(event);
    const top = spots.cardAfterHeader;
    const after = spots.cardAfterShare;
    const sheets = spots.sheetAtEnd;

    expect(top).toMatch(/^<a id="review-link" href="#to-review"><span><b>2<\/b> waiting for you to review<\/span>/);
    expect(top).toContain("Reported by guests (2)");
    expect(top.indexOf("Ed")).toBeLessThan(top.indexOf("Di"));
    expect(top).not.toContain("Al");
    expect(after).toContain("To review (2)");
    expect(after.indexOf("Al")).toBeLessThan(after.indexOf("Bea"));
    expect(after.indexOf("To review")).toBeLessThan(after.indexOf("Held for you (1)"));
    expect(after).toContain("after your plan’s 10 guests");
    expect(sheets).toContain('<dialog id="review-sheet"');
    expect(sheets).toContain('<dialog id="review-delete-sheet"');
    const none = await renderReviewSpots(empty);
    expect(none.cardAfterHeader + none.cardAfterShare + none.sheetAtEnd).not.toContain("<");
  });

  it("places photo review's reported card after the guest count, its review cards after sharing and its sheets at the end", async () => {
    const event = await makeEvent("free");
    await addPhoto(event.id, "waiting", "Al", 10, { approved: 0 });
    await addPhoto(event.id, "reported", "Di", 5);
    await report(event.id, "reported", 40);
    const cookie = await signIn("host-review-token");

    const html = await (await exports.default.fetch(`https://example.com/host/events/${event.id}`, { headers: { cookie } })).text();
    const settings = await (await exports.default.fetch(`https://example.com/host/events/${event.id}/settings`, { headers: { cookie } })).text();
    const sheets = ['<dialog id="qr-sheet"', '<dialog id="review-sheet"', '<dialog id="upgrade-sheet"'];
    const pages: [string, string[]][] = [
      [html, ['class="event-header"', 'class="card review reported"', 'class="sharecard"', 'class="card review"', ...sheets]],
      [settings, ['id="settings-card"', ...sheets]],
    ];
    for (const [body, order] of pages) {
      const indexes = order.map((text) => body.indexOf(text));
      expect(indexes.every((index) => index > 0)).toBe(true);
      expect([...indexes].sort((a, b) => a - b)).toEqual(indexes);
    }
    expect(html).not.toContain('id="settings-card"');
    expect(settings).not.toContain('class="card review');
  });
});

async function addPhoto(eventId: number, id: string, guest: string, at: number, flags: { approved?: number; held?: number } = {}) {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved, held) VALUES (?, ?, ?, 'image/jpeg', ?, ?, ?)")
    .bind(`${eventId}-${id}`, eventId, guest, at, flags.approved ?? 1, flags.held ?? 0)
    .run();
}

async function report(eventId: number, photoId: string, at: number, resolvedAt: number | null = null) {
  await env.DB.prepare("INSERT INTO photo_reports (photo_id, guest_id, created_at, resolved_at) VALUES (?, ?, ?, ?)").bind(`${eventId}-${photoId}`, crypto.randomUUID(), at, resolvedAt).run();
}

async function renderReviewSpots(event: OwnedEvent) {
  const load = photoReview.hostEventPage!.load!(env, event)!;
  const [result] = await env.DB.batch([load.statement]);
  const spots = load.render(result!);
  return { cardAfterHeader: String(spots.cardAfterHeader), cardAfterShare: String(spots.cardAfterShare), sheetAtEnd: String(spots.sheetAtEnd) };
}

describe("the host event page with parts", () => {
  it("places the challenges, invites and reveal parts where the page put them, with their styles after messages' and before the upgrade's", async () => {
    const event = await makeEvent("guests_50", { inviteOnly: true, revealAt: LATER });
    await addChallenge(event.id, "The cake", 1);
    await invite(event.id, "amy@example.com", 1);
    const cookie = await signIn("host-parts-token");

    const pageAt = async (path: string) => (await exports.default.fetch(`https://example.com/host/events/${event.id}${path}`, { headers: { cookie } })).text();
    const share = await pageAt("");
    const guestPage = await pageAt("/guest-page");
    const settings = await pageAt("/settings");
    const inOrder = (html: string, texts: string[]) => texts.map((text) => html.indexOf(text)).every((index, i, all) => index > 0 && (i === 0 || index > all[i - 1]!));

    expect(inOrder(share, ['class="event-header"', 'id="share"', 'id="checklist"', 'class="sharecard upgrade-card"'])).toBe(true);
    expect(inOrder(guestPage, ['data-sheet="welcome-sheet"', 'data-sheet="challenges-sheet"'])).toBe(true);
    expect(settings).toContain('id="settings-card"');
    expect(guestPage).not.toContain('id="settings-card"');
    for (const row of ['data-sheet="welcome-sheet"', 'data-sheet="challenges-sheet"']) expect(settings).not.toContain(row);
    expect(inOrder(settings, ['data-sheet="join-sheet"', 'data-sheet="reveal-sheet"', 'data-sheet="approval-sheet"'])).toBe(true);
    for (const row of ['data-sheet="join-sheet"', 'data-sheet="reveal-sheet"', 'data-sheet="approval-sheet"']) expect(guestPage).not.toContain(row);
    expect(inOrder(settings, ['<dialog id="welcome-sheet"', '<dialog id="challenges-sheet"', '<dialog id="join-sheet"', 'class="invite-add"', "amy@example.com", 'class="protect"', '<dialog id="reveal-sheet"', '<dialog id="approval-sheet"'])).toBe(true);
    expect(inOrder(settings, [messages.hostEventPage!.css!, challenges.hostEventPage!.css!, reveal.hostEventPage!.css!, UPGRADE_CSS])).toBe(true);
  });

  it("shows the plain guest count in the header when no part sets it, and the plan line when plans does", async () => {
    const event = await makeEvent("free");
    const render = async (parts: HostEventPageParts[]) => {
      const response = await renderHostEventPage(new Request(`https://example.com/host/events/${event.id}`), env, event, parts);
      return /<span class="guest-count">([^<]*)<\/span>/.exec(await response.text())?.[1];
    };

    expect(await render(PARTS)).toBe("0 guests");
    expect(await render([...PARTS, plans.hostEventPage!])).toBe("Free · 0 of 10 guests");
  });

  it("loads the page in one batch that carries the parts' statements, plus one for the stats", async () => {
    const full = await makeEvent("guests_50", { inviteOnly: true, revealAt: LATER });
    await addChallenge(full.id, "The cake", 1);
    await invite(full.id, "amy@example.com", 1);
    const justMe = await makeEvent("guests_50", { justMe: true });

    const load = async (event: OwnedEvent, page?: HostPage) => {
      const counter = { trips: 0, batches: [] as number[] };
      const request = new Request(`https://example.com/host/events/${event.id}`);
      const response = await renderHostEventPage(request, { ...env, DB: countRoundTrips(env.DB, counter) }, event, PARTS, [], page);
      expect(response.status).toBe(200);
      await response.text();
      return counter;
    };
    const fullLoad = await load(full);
    const justMeLoad = await load(justMe);

    const statsLoad = await load(full, "stats");
    expect(fullLoad.batches).toEqual([justMeLoad.batches[0]! + 2]);
    expect(statsLoad.batches).toEqual([...fullLoad.batches, STATS_STATEMENTS]);
    expect(statsLoad.trips).toBeLessThanOrEqual(MAX_ROUND_TRIPS);
    expect(fullLoad.trips).toBeLessThanOrEqual(MAX_ROUND_TRIPS);
    expect(justMeLoad.trips).toBe(fullLoad.trips);
  });
});
