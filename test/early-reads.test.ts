import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { Waits, heldEnv } from "./waits";

const ANN = "aaaaaaaa-1111-1111-1111-111111111111";
const BOB = "bbbbbbbb-2222-2222-2222-222222222222";
let token = "";
let eventId = 0;

beforeEach(async () => {
  token = crypto.randomUUID().replaceAll("-", "");
  const id = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('h@example.com', 'Party', '2099-06-01', ?, ?, 'guests_100') RETURNING id").bind(token, Date.now()).first<number>("id");
  eventId = id!;
  await env.DB.batch([addPhoto("Ann", ANN), addPhoto("Bob", BOB), addNote("Hello from Ann")]);
});

function addPhoto(name: string, guest: string): D1PreparedStatement {
  return env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at) VALUES (?, ?, ?, ?, 'image/png', ?)").bind(crypto.randomUUID(), eventId, name, guest, Date.now());
}

function addNote(body: string): D1PreparedStatement {
  return env.DB.prepare("INSERT INTO guestbook (id, event_id, guest_name, body, created_at) VALUES (?, ?, 'Ann', ?, ?)").bind(crypto.randomUUID(), eventId, body, Date.now());
}

const change = (sql: string) => env.DB.prepare(`UPDATE events SET ${sql} WHERE id = ?`).bind(eventId).run();

async function get(path: string, guest = ANN) {
  const waits = new Waits();
  const ctx = createExecutionContext();
  const headers = { cookie: `guest_name=Ann; guest_id_${token}=${guest}` };
  const response = await worker.fetch(new Request(`https://example.com/e/${token}${path}`, { headers, redirect: "manual" }), heldEnv(env, waits) as Env, ctx);
  const text = await response.text();
  const count = waits.rounds.length;
  const isOpenRecord = (call: string) => call.includes("INTO guest_opens");
  const reads = waits.rounds.filter((round) => !round.every(isOpenRecord)).length;
  await waitOnExecutionContext(ctx);
  return { status: response.status, text, waits: count, reads };
}

const PATHS = ["?fragment=1", "/guestbook", "/albums", "/slideshow", "/slideshow/photos"];

describe("reads that start beside the access check", () => {
  it.each(PATHS)("answer %s the same in one wait as in two", async (path) => {
    const first = await get(path);
    const second = await get(path);
    expect(first.status).toBe(200);
    expect(second.text).toBe(first.text);
    expect([first.waits, second.waits]).toEqual([2, 1]);
  });

  it.each(PATHS)("give nothing away for %s once the event has a password or has ended", async (path) => {
    const open = await get(path);
    expect(open.status).toBe(200);
    const { results } = await env.DB.prepare("SELECT id FROM photos WHERE event_id = ?").bind(eventId).all<{ id: string }>();
    const secrets = ["Hello from Ann", ...results.map(({ id }) => id)];
    for (const sql of ["password_hash = 'hash', password_salt = 'salt'", "password_hash = NULL, invite_only = 1", "invite_only = 0, expires_at = 1"]) {
      await change(sql);
      const closed = await get(path);
      expect(closed.text, sql).not.toBe(open.text);
      for (const secret of secrets) expect(closed.text, sql).not.toContain(secret);
    }
  });

  it("load a returning guest's whole page in one wait, and still count who opened it", async () => {
    const opens = () => env.DB.prepare("SELECT COUNT(*) AS n FROM guest_opens WHERE event_id = ?").bind(eventId).first<number>("n");
    const first = await get("", BOB);
    expect(await opens()).toBe(1);
    const second = await get("");
    expect(second.status).toBe(200);
    expect(second.text).toContain("Bob");
    expect([first.reads, second.reads]).toEqual([2, 1]);
    expect(await opens()).toBe(2);
  });

  it("don't count someone the event turns away", async () => {
    await get("", BOB);
    await change("password_hash = 'hash', password_salt = 'salt'");
    const closed = await get("");
    expect(closed.text).not.toContain("Hello from Ann");
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM guest_opens WHERE event_id = ?").bind(eventId).first<number>("n")).toBe(1);
  });

  it("hide other guests' photos as soon as the host holds them back", async () => {
    const others = async (path: string) => (await get(path)).text.includes("Bob");
    for (const path of ["?fragment=1", "/slideshow/photos"]) expect(await others(path), path).toBe(true);
    await change("reveal_mode = 'at', reveal_at = 4102444800000");
    for (const path of ["?fragment=1", "/slideshow/photos"]) expect(await others(path), path).toBe(false);
  });

  it("show a note written since the last visit", async () => {
    await get("/guestbook");
    await addNote("Second note").run();
    expect((await get("/guestbook")).text).toContain("Second note");
  });
});
