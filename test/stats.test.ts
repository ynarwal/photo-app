import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { eventStats } from "../src/features/stats";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const TOKEN = "e5".repeat(16);
const HOUR = 3600_000;
const DAY = 86400_000 * 20000;

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function seed() {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind("stats@example.com", "Stats party", "2026-08-01", TOKEN, Date.now())
    .first<{ id: number }>();
  const id = row!.id;
  const photos: [string, string, number, number][] = [
    ["p1", "Ann", 9 * HOUR, 1],
    ["p2", "Ann", 9 * HOUR + 5, 1],
    ["p3", "Bob", 14 * HOUR, 1],
    ["p4", "Cy", 14 * HOUR, 0],
  ];
  for (const [pid, name, at, approved] of photos) {
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, ?, 'image/jpeg', ?, ?)")
      .bind(pid, id, name, DAY + at, approved)
      .run();
  }
  await env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES ('p1', 'Bob', 1), ('p3', 'Ann', 1), ('p4', 'Ann', 1)").run();
  await env.DB.prepare("INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES ('p1', 'Bob', 'hi', 1), ('p4', 'Ann', 'hidden', 1)").run();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash("s-stats"), "stats@example.com", Date.now() + HOUR)
    .run();
  return id;
}

describe("event stats", () => {
  it("counts guests, photos, likes, comments, top uploaders and hours", async () => {
    const id = await seed();
    const stats = await eventStats(env, id);
    expect(stats).toMatchObject({ guests: 2, photos: 3, likes: 2, comments: 1 });
    expect(stats.top).toEqual([
      { name: "Ann", photos: 2 },
      { name: "Bob", photos: 1 },
    ]);
    expect(stats.hours).toHaveLength(24);
    expect(stats.hours[9]).toBe(2);
    expect(stats.hours[14]).toBe(1);
    expect(stats.hours.reduce((a, b) => a + b)).toBe(3);

    const page = await exports.default.fetch(`${ORIGIN}/host/events/${id}/stats`, { headers: { cookie: "session=s-stats" } });
    const body = await page.text();
    expect(body).toContain('<span id="stat-photos">3</span>');
    expect(body).toContain("<svg");
    expect(body).not.toContain("Charts fill in as guests upload.");

    const guest = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: { cookie: "guest_name=Ann" } });
    expect(await guest.text()).not.toContain('id="stats"');
  });
});

describe("top contributors", () => {
  it("lists only the five guests with the most photos, most first", async () => {
    const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
      .bind("top@example.com", "Top party", "2026-08-01", "d4".repeat(16), Date.now())
      .first<{ id: number }>();
    const id = row!.id;
    const guests = ["Ann", "Dee", "Eve", "Fay", "Gus", "Hal"];
    for (const [i, name] of guests.entries()) {
      for (let n = 0; n <= i; n++) {
        await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, ?, 'image/jpeg', ?, 1)")
          .bind(`x-${name}-${n}`, id, name, DAY)
          .run();
      }
    }
    const stats = await eventStats(env, id);
    expect(stats.top).toEqual([
      { name: "Hal", photos: 6 },
      { name: "Gus", photos: 5 },
      { name: "Fay", photos: 4 },
      { name: "Eve", photos: 3 },
      { name: "Dee", photos: 2 },
    ]);
  });
});

describe("typical time to first upload", () => {
  const TOKEN2 = "f6".repeat(16);
  let uploadCount = 0;

  async function guestUpload(gid: string, name: string) {
    const cookie = `guest_name=${name}; ${await signedGuestCookie(TOKEN2, gid)}`;
    await exports.default.fetch(`${ORIGIN}/e/${TOKEN2}`, { headers: { cookie } });
    const body = new FormData();
    body.append("original", new File([imageOfSize("image/jpeg", 10 + ++uploadCount)], "a.jpg", { type: "image/jpeg" }));
    body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
    const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN2}/photos`, { method: "POST", body, headers: { cookie } });
    return ((await res.json()) as { id: string }).id;
  }

  it("shows the median of each guest's open-to-first-upload time to the host only", async () => {
    const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
      .bind("stats@example.com", "Median party", "2026-08-01", TOKEN2, Date.now())
      .first<{ id: number }>();
    const id = row!.id;
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash("s-median"), "stats@example.com", Date.now() + HOUR)
      .run();
    const hostPage = () => exports.default.fetch(`${ORIGIN}/host/events/${id}/stats`, { headers: { cookie: "session=s-median" } });
    expect(await (await hostPage()).text()).toContain("Typical time to first upload: No uploads yet");

    const ann = "a0000000-0000-0000-0000-00000000000a";
    const bob = "b0000000-0000-0000-0000-00000000000b";
    const annPhoto = await guestUpload(ann, "Ann");
    const bobPhoto = await guestUpload(bob, "Bob");
    const START = 1_000_000;
    for (const [gid, photo, delay] of [[ann, annPhoto, 10_000], [bob, bobPhoto, 38_000]] as const) {
      await env.DB.prepare("UPDATE guest_opens SET opened_at = ? WHERE guest_id = ?").bind(START, gid).run();
      await env.DB.prepare("UPDATE photos SET created_at = ? WHERE id = ?").bind(START + delay, photo).run();
    }
    expect((await eventStats(env, id)).medianFirstUploadMs).toBe(24_000);
    expect(await (await hostPage()).text()).toContain("Typical time to first upload: 24 s");

    const guest = await exports.default.fetch(`${ORIGIN}/e/${TOKEN2}`, { headers: { cookie: "guest_name=Ann" } });
    expect(await guest.text()).not.toContain("Typical time to first upload");
  });
});

describe("failed uploads", () => {
  const TOKEN_A = "a7".repeat(16);
  const TOKEN_B = "b8".repeat(16);
  const UNKNOWN_TOKEN = "0".repeat(32);

  async function makeEvent(token: string, name: string) {
    const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
      .bind("stats@example.com", name, "2026-08-01", token, Date.now())
      .first<{ id: number }>();
    return row!.id;
  }

  it("counts reported failures per event and shows them to the host only", async () => {
    const idA = await makeEvent(TOKEN_A, "Failing party");
    const idB = await makeEvent(TOKEN_B, "Quiet party");
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash("s-failed"), "stats@example.com", Date.now() + HOUR)
      .run();
    const hostPage = async (id: number) =>
      (await exports.default.fetch(`${ORIGIN}/host/events/${id}/stats`, { headers: { cookie: "session=s-failed" } })).text();
    expect(await hostPage(idA)).toContain("Failed uploads: 0");

    for (let i = 0; i < 2; i++) {
      const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN_A}/upload-failed`, { method: "POST" });
      expect(res.status).toBe(204);
    }
    expect(await hostPage(idA)).toContain("Failed uploads: 2");
    expect(await hostPage(idB)).toContain("Failed uploads: 0");

    const guest = await exports.default.fetch(`${ORIGIN}/e/${TOKEN_A}`, { headers: { cookie: "guest_name=Ann" } });
    expect(await guest.text()).not.toContain("Failed uploads:");
    const unknown = await exports.default.fetch(`${ORIGIN}/e/${UNKNOWN_TOKEN}/upload-failed`, { method: "POST" });
    expect(unknown.status).toBe(404);
  });
});

describe("stat tiles", () => {
  const TILE_TOKEN = "c9".repeat(16);

  function tile(html: string, id: string) {
    const match = html.match(new RegExp(`<span class="tile-number"><span id="${id}">([^<]*)</span></span><span class="tile-label">([^<]*)</span>`));
    return match ? { number: match[1], label: match[2] } : null;
  }

  async function hostHtml(id: number, session: string) {
    const res = await exports.default.fetch(`${ORIGIN}/host/events/${id}/stats`, { headers: { cookie: `session=${session}` } });
    return res.text();
  }

  it("shows a dash for the typical first upload before anyone has uploaded", async () => {
    const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
      .bind("stats@example.com", "Tiles party", "2026-08-01", TILE_TOKEN, Date.now())
      .first<{ id: number }>();
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash("s-tiles"), "stats@example.com", Date.now() + HOUR)
      .run();
    const html = await hostHtml(row!.id, "s-tiles");
    expect(tile(html, "stat-first-upload")).toEqual({ number: "–", label: "Typical first upload" });
    expect(tile(html, "stat-failed-uploads")).toEqual({ number: "0", label: "Failed uploads" });
    expect(html).toContain("How long guests usually take to add their first photo");
    expect(html).toContain("Photos guests tried to upload that did not go through");
    expect(html).toContain("Charts fill in as guests upload.");
    expect(html).toContain('id="hour-readout"');
    expect(html).not.toContain("Tap or hover a bar");
  });

  it("sets tabular figures on the tile numbers", async () => {
    const row = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>();
    const html = await hostHtml(row!.id, "s-stats");
    const rule = html.split("\n").find((line) => line.startsWith(".tile-number {"));
    expect(rule).toContain("font-variant-numeric: tabular-nums;");
    expect(rule).toContain("font: 500 24px/1 var(--mono); letter-spacing: normal;");
  });

  it("lays the tiles out four across from 600px with hairlines and Studio type", async () => {
    const row = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>();
    const html = await hostHtml(row!.id, "s-stats");
    expect(html).toContain("@media (min-width: 600px) {\n  .tiles { grid-template-columns: repeat(4, 1fr); }\n  .tile-number { font-size: 30px; }\n  .tiles .tile:nth-child(n + 5) { grid-column: span 2; }\n}");
    expect(html).toContain(".tiles .tile { display: flex; flex-direction: column; gap: 6px; margin: -1px 0 0 -1px; padding: 16px 12px 16px 20px; border: 0; border-left: 1px solid var(--hairline); border-top: 1px solid var(--hairline); }");
    expect(html).toContain(".tile-label { color: var(--muted); font: 600 13px/1.25 var(--font); letter-spacing: normal; text-transform: none; }");
    expect(html).toContain(".tile-hint { color: var(--faint); font: 400 12px/1.45 var(--font); text-wrap: pretty; }");
    expect(html).toContain("#stats svg.hours { color: var(--dim); }");
    expect(html).toContain(".hours .fill.now { fill: var(--live); }");
    expect(html).toContain("#stats ol.top .count { color: var(--muted); font: 500 13px/1.6 var(--mono);");
    expect(html).toContain('<li><bdi>Ann</bdi> · <span class="count">2 photos</span></li>');
    expect(html).toContain("Tap or hover a bar to see its count.");
  });

  it("shows each known count as a number with its label", async () => {
    const row = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>();
    const html = await hostHtml(row!.id, "s-stats");
    expect(tile(html, "stat-guests")).toEqual({ number: "2", label: "Guests" });
    expect(tile(html, "stat-photos")).toEqual({ number: "3", label: "Photos" });
    expect(tile(html, "stat-likes")).toEqual({ number: "2", label: "Likes" });
    expect(tile(html, "stat-comments")).toEqual({ number: "1", label: "Comments" });
  });
});

it("shows a typical first upload of over a minute in minutes", async () => {
  const token = "e7".repeat(16);
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('stats@example.com', 'Slow party', '2026-08-01', ?, ?) RETURNING id").bind(token, Date.now()).first<{ id: number }>();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, 'stats@example.com', ?)").bind(await hash("s-slow"), Date.now() + HOUR).run();
  await env.DB.prepare("INSERT INTO guest_opens (event_id, guest_id, opened_at) VALUES (?, 'slow-guest', ?)").bind(event!.id, DAY).run();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, approved) VALUES ('slow-photo', ?, 'Ann', 'slow-guest', 'image/jpeg', ?, 1)").bind(event!.id, DAY + 95_000).run();
  const html = await (await exports.default.fetch(`${ORIGIN}/host/events/${event!.id}/stats`, { headers: { cookie: "session=s-slow" } })).text();
  expect(html).toContain("Typical time to first upload: 1 min 35 s");
  expect(html).toContain('<span id="stat-first-upload">2m</span>');
});

it("counts a first upload that lands before the recorded opening as no wait at all", async () => {
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('stats@example.com', 'Clock party', '2026-08-01', ?, ?) RETURNING id").bind("e8".repeat(16), Date.now()).first<{ id: number }>();
  await env.DB.prepare("INSERT INTO guest_opens (event_id, guest_id, opened_at) VALUES (?, 'early-guest', ?)").bind(event!.id, DAY + 5000).run();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, approved) VALUES ('early-photo', ?, 'Ann', 'early-guest', 'image/jpeg', ?, 1)").bind(event!.id, DAY).run();
  expect((await eventStats(env, event!.id)).medianFirstUploadMs).toBe(0);
});
