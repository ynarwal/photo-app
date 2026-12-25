import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const ALBUM_NAME_MAX = 50;
const COMMENT_MAX = 500;
const SELECTION_MAX = 50;

afterEach(() => vi.restoreAllMocks());

async function hash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function makeEvent() {
  const token = crypto.randomUUID().replaceAll("-", "");
  const email = `${token}@example.com`;
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Party', '2099-01-01', ?, ?) RETURNING id")
    .bind(email, token, Date.now())
    .first<{ id: number }>();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash(token), email, Date.now() + 3600_000).run();
  const guestId = crypto.randomUUID();
  return {
    token,
    eventId: row!.id,
    guestId,
    host: `session=${token}`,
    guest: `guest_name=Sam; guest_id_${token}=${guestId}`,
    stranger: `guest_name=Bo; guest_id_${token}=${crypto.randomUUID()}`,
  };
}

type Party = Awaited<ReturnType<typeof makeEvent>>;

async function addPhoto(party: Party, guestName = "Sam"): Promise<string> {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at) VALUES (?, ?, ?, ?, 'image/jpeg', ?)")
    .bind(id, party.eventId, guestName, party.guestId, Date.now())
    .run();
  return id;
}

async function partyWithPhoto() {
  const party = await makeEvent();
  return { ...party, photo: await addPhoto(party) };
}

type Sending = { method?: string; cookie?: string; body?: unknown; withEnv?: Env };

async function send(party: Party, path: string, { method = "POST", cookie = "", body, withEnv = env }: Sending = {}): Promise<Response> {
  const ctx = createExecutionContext();
  const payload = body === undefined ? null : typeof body === "string" ? body : JSON.stringify(body);
  const request = new Request<unknown, IncomingRequestCfProperties>(`${ORIGIN}/e/${party.token}${path}`, { method, headers: { cookie }, body: payload, redirect: "manual" });
  const response = await worker.fetch(request, withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

const answer = async (response: Response) => [response.status, await response.text()];
const json = async (response: Response) => [response.status, await response.json()];
const photoExists = async (id: string) => (await env.DB.prepare("SELECT 1 FROM photos WHERE id = ?").bind(id).first()) !== null;
const silenceErrors = () => vi.spyOn(console, "error").mockImplementation(() => {});

function failing<T extends object>(target: T, method: keyof T, replacement: (...args: never[]) => unknown): T {
  return new Proxy(target, {
    get(real, property) {
      if (property === method) return replacement;
      const value = Reflect.get(real, property);
      return typeof value === "function" ? value.bind(real) : value;
    },
  });
}

const storageFails = (reason: unknown): Env => Object.create(env, { PHOTOS: { value: failing(env.PHOTOS, "delete", () => Promise.reject(reason)) } });

const databaseKeepsPhotos = (): Env =>
  Object.create(env, {
    DB: {
      value: failing(env.DB, "prepare", (sql: string) => {
        if (sql.startsWith("DELETE FROM photos WHERE")) throw new Error("database is down");
        return env.DB.prepare(sql);
      }),
    },
  });

type Refusal = {
  who: string;
  action: string;
  path: (photo: string) => string;
  as: (party: Party) => string;
  status: number;
  message: string;
  body?: unknown;
  switchedOff?: "likes_enabled" | "comments_enabled";
};

const nobody = () => "";
const host = (party: Party) => party.host;
const guest = (party: Party) => party.guest;
const nameOnly = () => "guest_name=Sam";
const idOnly = (party: Party) => `guest_id_${party.token}=${party.guestId}`;

const REFUSALS: Refusal[] = [
  { who: "a guest", action: "creating an album", path: () => "/albums", as: guest, body: { name: "Day" }, status: 403, message: "Only the host can manage albums." },
  { who: "a guest", action: "renaming an album", path: () => "/albums/1/rename", as: guest, body: { name: "Day" }, status: 403, message: "Only the host can manage albums." },
  { who: "a guest", action: "deleting an album", path: () => "/albums/1/delete", as: guest, status: 403, message: "Only the host can manage albums." },
  { who: "the host, with a blank name,", action: "creating an album", path: () => "/albums", as: host, body: { name: "  " }, status: 400, message: "Enter an album name." },
  { who: "the host, with a number for a name,", action: "creating an album", path: () => "/albums", as: host, body: { name: 7 }, status: 400, message: "Enter an album name." },
  { who: "the host, sending broken JSON,", action: "creating an album", path: () => "/albums", as: host, body: "{", status: 400, message: "Enter an album name." },
  { who: "the host, sending a bare string,", action: "creating an album", path: () => "/albums", as: host, body: '"Day"', status: 400, message: "Enter an album name." },
  {
    who: "the host, with a name one too long,",
    action: "creating an album",
    path: () => "/albums",
    as: host,
    body: { name: "x".repeat(ALBUM_NAME_MAX + 1) },
    status: 400,
    message: "Album names must be 50 characters or fewer.",
  },
  { who: "a guest", action: "liking when likes are off", path: (p) => `/photos/${p}/like`, as: guest, switchedOff: "likes_enabled", status: 403, message: "The host turned off likes for this event." },
  { who: "a guest", action: "commenting when comments are off", path: (p) => `/photos/${p}/comments`, as: guest, body: { body: "Hi" }, switchedOff: "comments_enabled", status: 403, message: "The host turned off comments for this event." },
  { who: "someone with no name", action: "liking", path: (p) => `/photos/${p}/like`, as: nobody, status: 403, message: "Enter your name first." },
  { who: "someone with no name", action: "reporting", path: (p) => `/photos/${p}/report`, as: idOnly, status: 403, message: "Enter your name first." },
  { who: "someone with no guest id", action: "reporting", path: (p) => `/photos/${p}/report`, as: nameOnly, status: 403, message: "Enter your name first." },
  { who: "the uploader", action: "reporting their own photo", path: (p) => `/photos/${p}/report`, as: guest, status: 400, message: "You can’t report your own photo." },
  { who: "a guest", action: "highlighting", path: (p) => `/photos/${p}/star`, as: guest, status: 403, message: "Only the host can highlight photos." },
  { who: "a guest", action: "choosing the cover", path: (p) => `/photos/${p}/cover`, as: guest, status: 403, message: "Only the host can choose the cover photo." },
  { who: "a guest", action: "moving a photo to an album", path: (p) => `/photos/${p}/album`, as: guest, body: { album: null }, status: 403, message: "Only the host can move photos between albums." },
  { who: "the host, naming no album,", action: "moving a photo", path: (p) => `/photos/${p}/album`, as: host, body: {}, status: 400, message: "Choose an album." },
  { who: "the host, with album 1.5,", action: "moving a photo", path: (p) => `/photos/${p}/album`, as: host, body: { album: 1.5 }, status: 400, message: "Choose an album." },
  { who: "the host, sending broken JSON,", action: "moving a photo", path: (p) => `/photos/${p}/album`, as: host, body: "{", status: 400, message: "Choose an album." },
  { who: "someone with no name", action: "commenting", path: (p) => `/photos/${p}/comments`, as: nobody, body: { body: "Hi" }, status: 403, message: "Enter your name first." },
  { who: "a guest, with only spaces,", action: "commenting", path: (p) => `/photos/${p}/comments`, as: guest, body: { body: "   " }, status: 400, message: "Write a comment first." },
  { who: "a guest, sending broken JSON,", action: "commenting", path: (p) => `/photos/${p}/comments`, as: guest, body: "{", status: 400, message: "Write a comment first." },
  {
    who: "a guest, with one character too many,",
    action: "commenting",
    path: (p) => `/photos/${p}/comments`,
    as: guest,
    body: { body: "x".repeat(COMMENT_MAX + 1) },
    status: 400,
    message: "Comments must be 500 characters or fewer.",
  },
  { who: "a guest", action: "deleting a comment", path: (p) => `/photos/${p}/comments/1/delete`, as: guest, status: 403, message: "Only the host can delete comments." },
  { who: "a guest", action: "deleting everything by a name", path: () => "/photos/delete-by", as: guest, body: { name: "Sam" }, status: 403, message: "Only the host can delete a guest’s photos." },
  { who: "the host, with an empty name,", action: "deleting by name", path: () => "/photos/delete-by", as: host, body: { name: "" }, status: 400, message: "Say whose photos to delete." },
  { who: "the host, with a number for a name,", action: "deleting by name", path: () => "/photos/delete-by", as: host, body: { name: 5 }, status: 400, message: "Say whose photos to delete." },
  { who: "the host, sending broken JSON,", action: "deleting by name", path: () => "/photos/delete-by", as: host, body: "{", status: 400, message: "Say whose photos to delete." },
  { who: "another guest", action: "deleting a photo", path: (p) => `/photos/${p}/delete`, as: (party) => party.stranger, status: 403, message: "Only the host or the uploader can delete a photo." },
  { who: "someone with no guest id", action: "deleting a photo", path: (p) => `/photos/${p}/delete`, as: nameOnly, status: 403, message: "Only the host or the uploader can delete a photo." },
];

describe("who is refused, and what they are told", () => {
  it.each(REFUSALS)("$who $action is told: $message", async ({ path, as, body, switchedOff, status, message }) => {
    const party = await partyWithPhoto();
    if (switchedOff) await env.DB.prepare(`UPDATE events SET ${switchedOff} = 0 WHERE id = ?`).bind(party.eventId).run();
    const response = await send(party, path(party.photo), { cookie: as(party), body });
    expect(await answer(response)).toEqual([status, message]);
    expect(await photoExists(party.photo)).toBe(true);
  });
});

describe("what a success answers", () => {
  it("answers a new or renamed album with its id and name, at the longest length allowed", async () => {
    const party = await makeEvent();
    const longest = "x".repeat(ALBUM_NAME_MAX);
    const created = await send(party, "/albums", { cookie: party.host, body: { name: ` ${longest} ` } });
    const { id } = await created.clone().json<{ id: number }>();
    expect(await json(created)).toEqual([201, { id, name: longest }]);
    const renamed = await send(party, `/albums/${id}/rename`, { cookie: party.host, body: { name: "Day 2" } });
    expect(await json(renamed)).toEqual([200, { id, name: "Day 2" }]);
  });

  it("says which album a photo moved to, or that it left one", async () => {
    const party = await partyWithPhoto();
    const { id } = await (await send(party, "/albums", { cookie: party.host, body: { name: "Day" } })).json<{ id: number }>();
    const move = async (album: number | null) => json(await send(party, `/photos/${party.photo}/album`, { cookie: party.host, body: { album } }));
    expect(await move(id)).toEqual([200, { album: id }]);
    expect(await move(null)).toEqual([200, { album: null }]);
  });

  it("says whether a photo is now highlighted", async () => {
    const party = await partyWithPhoto();
    const star = async (method: string) => json(await send(party, `/photos/${party.photo}/star`, { method, cookie: party.host }));
    expect(await star("POST")).toEqual([200, { starred: true }]);
    expect(await star("DELETE")).toEqual([200, { starred: false }]);
  });

  it("accepts a comment of exactly the longest length", async () => {
    const party = await partyWithPhoto();
    const body = "x".repeat(COMMENT_MAX);
    const cookie = `guest_name=Sam; ${await signedGuestCookie(party.token, party.guestId)}`;
    const response = await send(party, `/photos/${party.photo}/comments`, { cookie, body: { body } });
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ guest_name: "Sam", body });
  });

  it("gives a guest an id on their first like, and keeps the one they have", async () => {
    const party = await partyWithPhoto();
    const like = (cookie: string) => send(party, `/photos/${party.photo}/like`, { cookie });
    expect((await like(nameOnly())).headers.get("set-cookie")).toContain(`guest_id_${party.token}=`);
    expect((await like(`guest_name=Sam; ${await signedGuestCookie(party.token, party.guestId)}`)).headers.get("set-cookie")).toBeNull();
  });

  it("lists likers by first name, whatever spaces were saved around it", async () => {
    const party = await partyWithPhoto();
    await env.DB.prepare("INSERT INTO guest_likes (photo_id, guest_id, guest_name, created_at) VALUES (?, ?, ?, ?)")
      .bind(party.photo, party.guestId, "  Mary   Jane  ", Date.now())
      .run();
    const response = await send(party, `/photos/${party.photo}/like`, { method: "GET", cookie: party.guest });
    expect(await json(response)).toEqual([200, { names: ["Mary"] }]);
  });
});

describe("deleting a selection", () => {
  const select = (party: Party, ids: unknown, withEnv: Env = env) => send(party, "/photos/delete", { cookie: party.host, body: { ids }, withEnv });

  it("takes exactly the most photos allowed", async () => {
    const party = await makeEvent();
    const ids = Array.from({ length: SELECTION_MAX }, () => crypto.randomUUID());
    expect(await json(await select(party, ids))).toEqual([200, { deleted: [], gone: ids }]);
  });

  it.each([
    { selection: "one photo too many", ids: (photo: string) => [photo, ...Array.from({ length: SELECTION_MAX }, () => crypto.randomUUID())] },
    { selection: "one bad id among good ones", ids: (photo: string) => [photo, "nonsense"] },
    { selection: "an id wrapped in a list", ids: (photo: string) => [[photo]] },
    { selection: "nothing", ids: () => [] },
  ])("refuses $selection and deletes nothing", async ({ ids }) => {
    const party = await partyWithPhoto();
    expect(await answer(await select(party, ids(party.photo)))).toEqual([400, "Select between 1 and 50 photos."]);
    expect(await photoExists(party.photo)).toBe(true);
  });
});

describe("when deleting a photo's files fails", () => {
  it.each([
    { failure: "an error", reason: new Error("storage is down"), logged: "storage is down" },
    { failure: "something that is not an error", reason: "storage is down", logged: "unknown error" },
  ])("logs which photo failed when storage throws $failure", async ({ reason, logged }) => {
    const log = silenceErrors();
    const party = await partyWithPhoto();
    const response = await send(party, `/photos/${party.photo}/delete`, { cookie: party.host, withEnv: storageFails(reason) });
    expect(response.status).toBe(204);
    expect(log).toHaveBeenCalledWith(`deleting photo ${party.photo} failed: ${logged}`);
  });

  it("carries on through the rest of a guest's photos and counts them as deleted", async () => {
    const log = silenceErrors();
    const party = await partyWithPhoto();
    const second = await addPhoto(party);
    const response = await send(party, "/photos/delete-by", { cookie: party.host, body: { name: "Sam" }, withEnv: storageFails(new Error("storage is down")) });
    expect(await json(response)).toEqual([200, { deleted: 2 }]);
    for (const id of [party.photo, second]) expect(log).toHaveBeenCalledWith(`deleting photo ${id} failed: storage is down`);
  });

  it("logs each photo in a selection that failed", async () => {
    const log = silenceErrors();
    const party = await partyWithPhoto();
    const response = await send(party, "/photos/delete", { cookie: party.host, body: { ids: [party.photo] }, withEnv: storageFails(new Error("storage is down")) });
    expect(await json(response)).toEqual([200, { deleted: [], gone: [party.photo] }]);
    expect(log).toHaveBeenCalledWith(`deleting photo ${party.photo} failed: storage is down`);
  });
});

describe("when the photo could not be removed", () => {
  it("does not tell the person it was deleted", async () => {
    silenceErrors();
    const party = await partyWithPhoto();
    const response = await send(party, `/photos/${party.photo}/delete`, { cookie: party.host, withEnv: databaseKeepsPhotos() });
    expect(response.status).toBe(500);
    expect(await photoExists(party.photo)).toBe(true);
  });

  it("counts it as left when deleting by name", async () => {
    silenceErrors();
    const party = await partyWithPhoto();
    const response = await send(party, "/photos/delete-by", { cookie: party.host, body: { name: "Sam" }, withEnv: databaseKeepsPhotos() });
    expect(await json(response)).toEqual([200, { deleted: 0, left: 1 }]);
  });
});
