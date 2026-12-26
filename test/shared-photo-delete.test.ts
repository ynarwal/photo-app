import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { imageBytes, imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const FILE = [1, 2, 3];

type Guest = { id: string; cookie: string };

function call(method: string, path: string, cookie: string, body: BodyInit | null = null) {
  return exports.default.fetch(`${ORIGIN}${path}`, { method, headers: { cookie }, body, redirect: "manual" });
}

async function makeEvent(revealMode: "now" | "never"): Promise<string> {
  const token = crypto.randomUUID().replaceAll("-", "");
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, reveal_mode) VALUES ('shared@example.com', 'Party', '2026-06-01', ?, ?, ?)")
    .bind(token, Date.now(), revealMode)
    .run();
  return token;
}

async function guest(token: string, name: string): Promise<Guest> {
  const id = crypto.randomUUID();
  return { id, cookie: `guest_name=${name}; ${await signedGuestCookie(token, id)}` };
}

async function upload(token: string, { cookie }: Guest, bytes: number[]): Promise<string> {
  const body = new FormData();
  body.append("original", new File([imageBytes("image/jpeg", bytes)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 3)], "t.jpg", { type: "image/jpeg" }));
  const response = await call("POST", `/e/${token}/photos`, cookie, body);
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

const remove = async (token: string, { cookie }: Guest, id: string) => (await call("POST", `/e/${token}/photos/${id}/delete`, cookie)).status;
const open = async (token: string, { cookie }: Guest, id: string) => (await call("GET", `/e/${token}/photos/${id}/original`, cookie)).status;
const owner = (id: string) => env.DB.prepare("SELECT guest_id, guest_name FROM photos WHERE id = ?").bind(id).first();
const claims = (id: string) => env.DB.prepare("SELECT COUNT(*) AS n FROM photo_uploaders WHERE photo_id = ?").bind(id).first("n");

describe("a photo two guests added, deleted by the one who added it first", () => {
  it("stays as the other guest's photo, under their name", async () => {
    const token = await makeEvent("now");
    const [ann, bob] = [await guest(token, "Ann"), await guest(token, "Bob")];
    const shared = await upload(token, ann, FILE);
    expect(await upload(token, bob, FILE)).toBe(shared);
    await upload(token, bob, [7, 7]);

    expect(await remove(token, ann, shared)).toBe(204);
    expect(await open(token, bob, shared)).toBe(200);
    expect(await owner(shared)).toEqual({ guest_id: bob.id, guest_name: "Bob" });
    expect(await claims(shared)).toBe(0);
    expect(await remove(token, ann, shared)).toBe(403);
  });

  it("doesn't keep the name of the guest who deleted it", async () => {
    const token = await makeEvent("now");
    const [ann, bob] = [await guest(token, "Ann"), await guest(token, "Bob")];
    const shared = await upload(token, ann, FILE);
    await upload(token, bob, FILE);
    expect(await remove(token, ann, shared)).toBe(204);
    expect(await owner(shared)).toEqual({ guest_id: bob.id, guest_name: "A guest" });
  });

  it("survives the first guest's delete arriving twice at once", async () => {
    const token = await makeEvent("now");
    for (let round = 1; round <= 5; round++) {
      const [ann, bob] = [await guest(token, "Ann"), await guest(token, "Bob")];
      const shared = await upload(token, ann, [round]);
      await upload(token, bob, [round]);
      await Promise.all([remove(token, ann, shared), remove(token, ann, shared)]);
      expect(await open(token, bob, shared)).toBe(200);
    }
  });

  it("is held when the next guest is past the plan's limit, and goes first to one who isn't", async () => {
    const FREE_GUESTS = 10;
    const token = await makeEvent("now");
    await env.DB.prepare("UPDATE events SET plan = 'free' WHERE share_token = ?").bind(token).run();
    const guests = await Promise.all(Array.from({ length: FREE_GUESTS + 1 }, (_, i) => guest(token, `G${i + 1}`)));
    for (const [i, each] of guests.entries()) await upload(token, each, [50, i]);
    const [first, second, late] = [guests[0]!, guests[1]!, guests[FREE_GUESTS]!];
    const shared = await upload(token, first, FILE);
    await upload(token, late, FILE);
    await upload(token, second, FILE);
    const state = () => env.DB.prepare("SELECT guest_id, held FROM photos WHERE id = ?").bind(shared).first();

    expect(await remove(token, first, shared)).toBe(204);
    expect(await state()).toEqual({ guest_id: second.id, held: 0 });
    expect(await remove(token, second, shared)).toBe(204);
    expect(await state()).toEqual({ guest_id: late.id, held: 1 });
  });

  it("is never held on the biggest plan, even when the next guest is past its 500th", async () => {
    const token = await makeEvent("now");
    await env.DB.prepare("UPDATE events SET plan = 'guests_500' WHERE share_token = ?").bind(token).run();
    const first = await guest(token, "First");
    const shared = await upload(token, first, FILE);
    await env.DB.batch(
      Array.from({ length: 500 }, (_, i) =>
        env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) SELECT id, ?, ? FROM events WHERE share_token = ?").bind(`seeded-${i}`, Date.now(), token),
      ),
    );
    const late = await guest(token, "Late");
    await upload(token, late, FILE);

    expect(await remove(token, first, shared)).toBe(204);
    expect(await env.DB.prepare("SELECT guest_id, held FROM photos WHERE id = ?").bind(shared).first()).toEqual({ guest_id: late.id, held: 0 });
  });

  it("is out of the first guest's reach before the reveal", async () => {
    const token = await makeEvent("never");
    const [ann, bob] = [await guest(token, "Ann"), await guest(token, "Bob")];
    const shared = await upload(token, ann, FILE);
    await upload(token, bob, FILE);

    expect(await remove(token, ann, shared)).toBe(204);
    expect(await open(token, ann, shared)).toBe(404);
    expect(await open(token, bob, shared)).toBe(200);
  });

  it("passes to each guest in turn and is deleted with its files by the last", async () => {
    const token = await makeEvent("now");
    const guests = await Promise.all(["Ann", "Bob", "Cat"].map((name) => guest(token, name)));
    const ids = [];
    for (const each of guests) ids.push(await upload(token, each, FILE));
    const shared = ids[0]!;
    expect(new Set(ids).size).toBe(1);

    expect(await remove(token, guests[0]!, shared)).toBe(204);
    expect(await owner(shared)).toMatchObject({ guest_id: guests[1]!.id });
    expect(await remove(token, guests[1]!, shared)).toBe(204);
    expect(await owner(shared)).toMatchObject({ guest_id: guests[2]!.id });
    expect(await remove(token, guests[2]!, shared)).toBe(204);
    expect(await owner(shared)).toBeNull();
    expect(await open(token, guests[2]!, shared)).toBe(404);
    await vi.waitFor(async () => expect((await env.PHOTOS.list()).objects.filter((file) => file.key.includes(shared))).toEqual([]));
  });

  it("is deleted for everyone when the host deletes it", async () => {
    const token = await makeEvent("now");
    const [ann, bob] = [await guest(token, "Ann"), await guest(token, "Bob")];
    const shared = await upload(token, ann, FILE);
    await upload(token, bob, FILE);
    const session = crypto.randomUUID();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, 'shared@example.com', ?)").bind(hash, Date.now() + 60_000).run();

    expect(await remove(token, { id: "", cookie: `session=${session}` }, shared)).toBe(204);
    expect(await open(token, bob, shared)).toBe(404);
  });
});
