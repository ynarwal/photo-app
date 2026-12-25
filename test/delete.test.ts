import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { imageOfSize } from "./fake-images";
import worker from "../src/index";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const DELETE_MARKUP = '<button type="button" id="delete"';
let uploadCount = 0;
const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string, token: string) {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function setup(token: string, host: string) {
  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(host, "Party", "2026-06-01", token, Date.now())
    .run();
  const body = new FormData();
  body.append("original", jpeg(7 + ++uploadCount));
  body.append("thumb", jpeg(3));
  body.append("display", jpeg(5));
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, {
    method: "POST",
    body,
    headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(token, crypto.randomUUID())}` },
  });
  return ((await res.json()) as { id: string }).id;
}

const del = (token: string, id: string, cookie?: string) =>
  exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/delete`, {
    method: "POST",
    headers: cookie ? { cookie } : {},
  });

describe("host deletes a photo", () => {
  it("removes the row and both files", async () => {
    const token = "a".repeat(32);
    const id = await setup(token, "owner@example.com");
    const cookie = await signIn("owner@example.com", "tok-owner-1");
    const res = await del(token, id, cookie);
    expect(res.status).toBe(204);
    expect(await env.DB.prepare("SELECT id FROM photos WHERE id = ?").bind(id).first()).toBeNull();
    const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>();
    await vi.waitFor(async () => expect(await env.PHOTOS.head(`events/${event!.id}/${id}/original`)).toBeNull());
    await vi.waitFor(async () => expect(await env.PHOTOS.head(`events/${event!.id}/${id}/thumb`)).toBeNull());
    await vi.waitFor(async () => expect(await env.PHOTOS.head(`events/${event!.id}/${id}/display`)).toBeNull());
    expect((await del(token, id, cookie)).status).toBe(404);
  });

  it("refuses guests and other hosts", async () => {
    const token = "b".repeat(32);
    const id = await setup(token, "owner2@example.com");
    const other = await signIn("other@example.com", "tok-other-1");
    expect((await del(token, id)).status).toBe(403);
    expect((await del(token, id, "guest_name=Ann")).status).toBe(403);
    expect((await del(token, id, other)).status).toBe(403);
    expect(await env.DB.prepare("SELECT id FROM photos WHERE id = ?").bind(id).first()).not.toBeNull();
  });

  it("shows delete buttons only to the event's host", async () => {
    const token = "c".repeat(32);
    await setup(token, "owner3@example.com");
    const owner = await signIn("owner3@example.com", "tok-owner-3");
    const other = await signIn("other3@example.com", "tok-other-3");
    const page = (cookie: string) =>
      exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: `guest_name=Ann; ${cookie}` } }).then((r) => r.text());
    expect(await page(owner)).toContain(`${DELETE_MARKUP} class="pill" aria-label="Delete photo">`);
    expect(await page(other)).toContain(`${DELETE_MARKUP} class="pill" aria-label="Delete photo" hidden>`);
    expect(await page("x=1")).toContain(`${DELETE_MARKUP} class="pill" aria-label="Delete photo" hidden>`);
  });
});

describe("guest deletes their own photo", () => {
  const upload = async (token: string, cookie: string) => {
    const body = new FormData();
    body.append("original", jpeg(7 + ++uploadCount));
    body.append("thumb", jpeg(3));
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie } });
    return ((await res.json()) as { id: string }).id;
  };
  const guestA = async (token: string) => `guest_name=Ann; ${await signedGuestCookie(token, "11111111-1111-1111-1111-111111111111")}`;
  const guestB = async (token: string) => `guest_name=Bob; ${await signedGuestCookie(token, "22222222-2222-2222-2222-222222222222")}`;

  it("lets the uploader delete, and gives 403 for someone else's photo", async () => {
    const token = "d".repeat(32);
    await setup(token, "owner4@example.com");
    const mine = await upload(token, await guestA(token));
    const theirs = await upload(token, await guestB(token));
    expect((await del(token, theirs, await guestA(token))).status).toBe(403);
    expect(await env.DB.prepare("SELECT id FROM photos WHERE id = ?").bind(theirs).first()).not.toBeNull();
    expect((await del(token, mine, await guestA(token))).status).toBe(204);
    expect(await env.DB.prepare("SELECT id FROM photos WHERE id = ?").bind(mine).first()).toBeNull();
  });

  it("filters the grid to Mine and sets the id cookie on first visit", async () => {
    const token = "e".repeat(32);
    await setup(token, "owner5@example.com");
    const mine = await upload(token, await guestA(token));
    const theirs = await upload(token, await guestB(token));
    const page = async (qs: string) =>
      exports.default.fetch(`${ORIGIN}/e/${token}${qs}`, { headers: { cookie: await guestA(token) } }).then((r) => r.text());
    const all = await page("");
    expect(all).toContain(`data-id="${mine}"`);
    expect(all).toContain(`data-id="${theirs}"`);
    const only = await page("?mine=1");
    expect(only).toContain(`data-id="${mine}"`);
    expect(only).not.toContain(`data-id="${theirs}"`);
    const first = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Cy" } });
    expect(first.headers.get("set-cookie")).toContain(`guest_id_${token}=`);
  });
});

describe("deleting several selected photos at once", () => {
  const upload = async (token: string, cookie: string) => {
    const body = new FormData();
    body.append("original", jpeg(7 + ++uploadCount));
    body.append("thumb", jpeg(3));
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie } });
    return ((await res.json()) as { id: string }).id;
  };
  const guestA = async (token: string) => `guest_name=Ann; ${await signedGuestCookie(token, "11111111-1111-1111-1111-111111111111")}`;
  const guestB = async (token: string) => `guest_name=Bob; ${await signedGuestCookie(token, "22222222-2222-2222-2222-222222222222")}`;
  const bulk = (token: string, ids: string[], cookie: string) =>
    exports.default.fetch(`${ORIGIN}/e/${token}/photos/delete`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ ids }),
    });
  const deletedIds = async (res: Response) => ((await res.json()) as { deleted: string[] }).deleted;
  const remaining = async (ids: string[]) =>
    (await Promise.all(ids.map((id) => env.DB.prepare("SELECT id FROM photos WHERE id = ?").bind(id).first()))).filter(Boolean).length;

  it("lets the host remove every selected photo", async () => {
    const token = "f".repeat(32);
    await setup(token, "bulk-owner@example.com");
    const ids = [await upload(token, await guestA(token)), await upload(token, await guestB(token))];
    const owner = await signIn("bulk-owner@example.com", "tok-bulk-owner");
    expect((await deletedIds(await bulk(token, ids, owner))).sort()).toEqual([...ids].sort());
    expect(await remaining(ids)).toBe(0);
  });

  it("lets a guest remove only their own photos from the selection", async () => {
    const token = "9".repeat(32);
    await setup(token, "bulk-owner2@example.com");
    const mine = await upload(token, await guestA(token));
    const theirs = await upload(token, await guestB(token));
    expect(await deletedIds(await bulk(token, [mine, theirs], await guestA(token)))).toEqual([mine]);
    expect(await remaining([mine])).toBe(0);
    expect(await remaining([theirs])).toBe(1);
  });

  it("ignores photos that belong to another event", async () => {
    const token = "8".repeat(32);
    const otherToken = "7".repeat(32);
    await setup(token, "bulk-owner3@example.com");
    await setup(otherToken, "bulk-owner4@example.com");
    const elsewhere = await upload(otherToken, await guestA(otherToken));
    const owner = await signIn("bulk-owner3@example.com", "tok-bulk-owner3");
    expect(await deletedIds(await bulk(token, [elsewhere], owner))).toEqual([]);
    expect(await deletedIds(await bulk(token, [elsewhere], "guest_name=Cy"))).toEqual([]);
    expect(await remaining([elsewhere])).toBe(1);
  });

  it("refuses an empty or malformed selection", async () => {
    const token = "6".repeat(32);
    await setup(token, "bulk-owner5@example.com");
    expect((await bulk(token, [], "guest_name=Ann")).status).toBe(400);
    expect((await bulk(token, ["nope"], "guest_name=Ann")).status).toBe(400);
  });
});

describe("deleting every photo by one guest", () => {
  const upload = async (token: string, name: string) => {
    const body = new FormData();
    body.append("original", jpeg(7 + ++uploadCount));
    body.append("thumb", jpeg(3));
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=${name}; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
    return ((await res.json()) as { id: string }).id;
  };
  const deleteBy = (token: string, name: string, cookie: string) =>
    exports.default.fetch(`${ORIGIN}/e/${token}/photos/delete-by`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ name }),
    });
  const exists = async (id: string) => (await env.DB.prepare("SELECT id FROM photos WHERE id = ?").bind(id).first()) !== null;

  it("removes only that guest's photos in that event", async () => {
    const token = "5".repeat(32);
    const otherToken = "4".repeat(32);
    await setup(token, "by-owner@example.com");
    await setup(otherToken, "by-owner2@example.com");
    const sam = [await upload(token, "Sam"), await upload(token, "Sam")];
    const ann = await upload(token, "Ann");
    const samElsewhere = await upload(otherToken, "Sam");
    const owner = await signIn("by-owner@example.com", "tok-by-owner");
    const res = await deleteBy(token, "Sam", owner);
    expect(await res.json()).toEqual({ deleted: 2 });
    expect(await exists(sam[0]!)).toBe(false);
    expect(await exists(sam[1]!)).toBe(false);
    expect(await exists(ann)).toBe(true);
    expect(await exists(samElsewhere)).toBe(true);
  });

  it("refuses anyone but the host", async () => {
    const token = "3".repeat(32);
    await setup(token, "by-owner3@example.com");
    const sam = await upload(token, "Sam");
    expect((await deleteBy(token, "Sam", "guest_name=Sam")).status).toBe(403);
    expect(await exists(sam)).toBe(true);
  });
});

describe("a delete that fails partway", () => {
  afterEach(() => vi.restoreAllMocks());

  // Storage that turns down one photo's files, and a database that turns down another photo's rows.
  function failingFor({ files, rows }: { files?: string; rows?: string }): Env {
    const photos = new Proxy(env.PHOTOS, {
      get(target, property) {
        if (property === "delete") {
          return async (keys: string[]) => {
            if (files && keys.some((key) => key.includes(files))) throw new Error("storage is down");
            await target.delete(keys);
          };
        }
        const value = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    let isRefused = false;
    const refuseWhenBound = (statement: D1PreparedStatement): D1PreparedStatement =>
      new Proxy(statement, {
        get(target, property) {
          if (property === "bind") {
            return (...values: unknown[]) => {
              isRefused ||= values[0] === rows;
              return target.bind(...values);
            };
          }
          const value = Reflect.get(target, property);
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
    const db = new Proxy(env.DB, {
      get(target, property) {
        if (property === "prepare") return (sql: string) => (sql.startsWith("DELETE FROM photos ") ? refuseWhenBound(target.prepare(sql)) : target.prepare(sql));
        if (property === "batch") {
          return async (statements: D1PreparedStatement[]) => {
            const isThisOne = isRefused;
            isRefused = false;
            if (isThisOne) throw new Error("the database is down");
            return target.batch(statements);
          };
        }
        const value = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    return Object.create(env, { PHOTOS: { value: photos }, DB: { value: db } });
  }

  async function eventWithPhotos(count: number) {
    const token = crypto.randomUUID().replaceAll("-", "");
    const email = `${token}@example.com`;
    await setup(token, email);
    const { id: eventId } = (await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>())!;
    const ids = Array.from({ length: count }, () => crypto.randomUUID());
    for (const id of ids) {
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Sam', 'image/jpeg', ?)").bind(id, eventId, Date.now()).run();
      await env.PHOTOS.put(`events/${eventId}/${id}/original`, "x");
    }
    return { token, eventId, ids, owner: await signIn(email, `tok-${token}`) };
  }

  async function post(token: string, path: string, cookie: string, body: object, withEnv: Env = env) {
    const ctx = createExecutionContext();
    const request = new Request<unknown, IncomingRequestCfProperties>(`${ORIGIN}/e/${token}/photos/${path}`, { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) });
    const response = await worker.fetch(request, withEnv, ctx);
    await waitOnExecutionContext(ctx);
    return response;
  }

  it("still deletes the other selected photos, and says which went", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { token, ids, owner } = await eventWithPhotos(3);
    const response = await post(token, "delete", owner, { ids }, failingFor({ rows: ids[1]! }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: [ids[0], ids[2]] });
    expect(log).toHaveBeenCalledWith(`deleting photo ${ids[1]} failed: the database is down`);
  });

  it("counts a photo as gone when only its files were left behind, or when it was deleted earlier", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { token, ids, owner } = await eventWithPhotos(2);
    const first = await post(token, "delete", owner, { ids }, failingFor({ files: ids[0]! }));
    expect(await first.json()).toEqual({ deleted: [ids[1]], gone: [ids[0]] });
    const again = await post(token, "delete", owner, { ids });
    expect(await again.json()).toEqual({ deleted: [], gone: ids });
  });

  it("doesn't count another guest's photo as gone", async () => {
    const { token, ids } = await eventWithPhotos(1);
    const response = await post(token, "delete", `guest_name=Ann; guest_id_${token}=11111111-1111-1111-1111-111111111111`, { ids });
    expect(await response.json()).toEqual({ deleted: [] });
  });

  it("goes on with the rest of a guest's photos, and says how many are left", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { token, ids, owner } = await eventWithPhotos(3);
    const response = await post(token, "delete-by", owner, { name: "Sam" }, failingFor({ rows: ids[0]! }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: 2, left: 1 });
    expect(await (await post(token, "delete-by", owner, { name: "Sam" })).json()).toEqual({ deleted: 1 });
  });
});
