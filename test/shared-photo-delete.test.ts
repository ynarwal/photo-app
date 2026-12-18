import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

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

function guest(token: string, name: string): Guest {
  const id = crypto.randomUUID();
  return { id, cookie: `guest_name=${name}; guest_id_${token}=${id}` };
}

async function upload(token: string, { cookie }: Guest, bytes: number[]): Promise<string> {
  const body = new FormData();
  body.append("original", new File([new Uint8Array(bytes)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([new Uint8Array(3)], "t.jpg", { type: "image/jpeg" }));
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
    const [ann, bob] = [guest(token, "Ann"), guest(token, "Bob")];
    const shared = await upload(token, ann, FILE);
    expect(await upload(token, bob, FILE)).toBe(shared);
    await upload(token, bob, [7, 7]);

    expect(await remove(token, ann, shared)).toBe(204);
    expect(await open(token, bob, shared)).toBe(200);
    expect(await owner(shared)).toEqual({ guest_id: bob.id, guest_name: "Bob" });
    expect(await claims(shared)).toBe(0);
    expect(await remove(token, ann, shared)).toBe(403);
  });

  it("is out of the first guest's reach before the reveal", async () => {
    const token = await makeEvent("never");
    const [ann, bob] = [guest(token, "Ann"), guest(token, "Bob")];
    const shared = await upload(token, ann, FILE);
    await upload(token, bob, FILE);

    expect(await remove(token, ann, shared)).toBe(204);
    expect(await open(token, ann, shared)).toBe(404);
    expect(await open(token, bob, shared)).toBe(200);
  });

  it("passes to each guest in turn and is deleted with its files by the last", async () => {
    const token = await makeEvent("now");
    const guests = ["Ann", "Bob", "Cat"].map((name) => guest(token, name));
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
    expect((await env.PHOTOS.list()).objects.filter((file) => file.key.includes(shared))).toEqual([]);
  });

  it("is deleted for everyone when the host deletes it", async () => {
    const token = await makeEvent("now");
    const [ann, bob] = [guest(token, "Ann"), guest(token, "Bob")];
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
