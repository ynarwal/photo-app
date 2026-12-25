import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addPhoto, deleteAsGuest, expectedSurfaces, findFile, findPhoto, newModel, removeAlbum, removePhoto, upgrade,
  type Model, type Reveal, type Surfaces, type Viewer,
} from "./photo-model";
import { signedGuestCookie } from "./guest-cookie";
import { imageOfSize } from "./fake-images";

const FIRST_SEED = 1;
const RUNS = 12;
const STEPS = 30;
const RUN_TIMEOUT_MS = 30_000;

const ORIGIN = "https://example.com";
const HOUR = 3600_000;
const FILES = [1, 2, 3];
const REVEALS: Reveal[] = ["now", "now", "never", "past", "future"];
const TIER = { plan: "guests_25", guests: 25 };
const NEXT_TIER = { plan: "guests_50", guests: 50 };
// Either way one tier has room for only two more guests, so the third one to add a photo is past its limit.
const EARLIER_GUESTS = [TIER.guests - 2, NEXT_TIER.guests - 2];

type Guest = { name: string; id: string; cookie: string };
type World = { eventId: number; token: string; hostCookie: string; contributors: Guest[]; onlyLooks: Guest; model: Model; isUpgraded: boolean };
type Random = () => number;
type Action = { name: string; weight: number; run: (world: World, random: Random) => Promise<string> };

// Mulberry32: a tiny seeded generator, so a failure can be replayed from its seed.
function generator(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(random: Random, options: readonly T[]): T => options[Math.floor(random() * options.length)]!;
const toHex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
const fileBytes = (file: number) => imageOfSize("image/jpeg", 20, file);

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", bytes));
}

function call(method: string, path: string, cookie: string, body: BodyInit | null = null): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}${path}`, { method, headers: { cookie }, body, redirect: "manual" });
}

function postForm(path: string, cookie: string, fields: Record<string, string | File>): Promise<Response> {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return call("POST", path, cookie, form);
}

const postJson = (path: string, cookie: string, data: unknown) => call("POST", path, cookie, JSON.stringify(data));

async function makeWorld(seed: number, random: Random): Promise<World> {
  const email = `random-${seed}@example.com`;
  const token = crypto.randomUUID().replaceAll("-", "");
  const event = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES (?, 'Party', '2026-06-01', ?, ?, ?, ?) RETURNING id",
  )
    .bind(email, token, Date.now(), Date.now() + 24 * HOUR, TIER.plan)
    .first<{ id: number }>();
  const eventId = event!.id;
  const session = crypto.randomUUID();
  const earlierGuests = Array.from({ length: pick(random, EARLIER_GUESTS) }, () => crypto.randomUUID());
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await sha256(new TextEncoder().encode(session)), email, Date.now() + HOUR),
    ...earlierGuests.map((id) => env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(eventId, id, Date.now())),
  ]);
  const guest = async (name: string): Promise<Guest> => {
    const id = crypto.randomUUID();
    return { name, id, cookie: `guest_name=${name}; guest_event_${eventId}=${id}; ${await signedGuestCookie(token, id)}` };
  };
  return {
    eventId,
    token,
    hostCookie: `session=${session}`,
    contributors: await Promise.all(["Ann", "Bob", "Cat"].map(guest)),
    onlyLooks: await guest("Dee"),
    model: newModel(earlierGuests, TIER.guests),
    isUpgraded: false,
  };
}

// Every run starts with an upload, so there is always a photo here, or a deleted one.
const anyPhotoId = ({ model }: World, random: Random) => pick(random, [...model.photos.map((photo) => photo.id), ...model.deletedIds.slice(-1)]);
const anyAlbum = ({ model }: World, random: Random) => pick(random, [null, ...model.albums, ...model.removedAlbums.slice(-1)]);
const labelOf = ({ model }: World, id: string | undefined) => (id === undefined ? "no photo" : (findPhoto(model, id)?.label ?? "a deleted photo"));
const albumLabel = (album: number | null) => (album === null ? "" : ` to album ${album}`);

async function upload(world: World, random: Random): Promise<string> {
  const { model, token } = world;
  const guest = pick(random, world.contributors);
  const file = pick(random, FILES);
  const album = anyAlbum(world, random);
  const response = await postForm(`/e/${token}/photos`, guest.cookie, {
    original: new File([fileBytes(file)], "a.jpg", { type: "image/jpeg" }),
    thumb: new File([fileBytes(9)], "t.jpg", { type: "image/jpeg" }),
    album: album === null ? "" : String(album),
  });
  const action = `${guest.name} uploads file ${file}${albumLabel(album)}`;
  expect(response.status, action).toBe(201);
  const saved = (await response.json()) as { id: string; pending: boolean; album?: string };
  const photo = addPhoto(model, guest.id, file, album, saved.id);
  expect({ id: saved.id, pending: saved.pending, album: saved.album }, action).toEqual({ id: photo.id, pending: !photo.isApproved, album: photo.album?.toString() });
  return `${action} (${photo.label})`;
}

async function claimKnown(world: World, random: Random): Promise<string> {
  const { model, token } = world;
  const guest = pick(random, world.contributors);
  const file = pick(random, FILES);
  const album = anyAlbum(world, random);
  const response = await postJson(`/e/${token}/photos/known`, guest.cookie, { hash: await sha256(fileBytes(file)), album: album === null ? null : String(album) });
  const action = `${guest.name} asks whether file ${file} is known, for adding${albumLabel(album)}`;
  const answer = (await response.json()) as { known: boolean; id?: string };
  const copy = findFile(model, file);
  expect({ status: response.status, known: answer.known, id: answer.id }, action).toEqual({ status: 200, known: copy !== undefined, id: copy?.id });
  if (copy) addPhoto(model, guest.id, file, album, copy.id);
  return `${action} (${labelOf(world, copy?.id)})`;
}

async function guestDeletes(world: World, random: Random): Promise<string> {
  const guest = pick(random, world.contributors);
  const id = anyPhotoId(world, random);
  const action = `${guest.name} deletes ${labelOf(world, id)}`;
  const photo = findPhoto(world.model, id);
  const outcome = photo ? deleteAsGuest(world.model, photo, guest.id) : "refused";
  const response = await call("POST", `/e/${world.token}/photos/${id}/delete`, guest.cookie);
  expect(response.status, action).toBe(outcome === "allowed" ? 204 : 403);
  return action;
}

async function hostDeletes(world: World, random: Random): Promise<string> {
  const id = anyPhotoId(world, random);
  const action = `the host deletes ${labelOf(world, id)}`;
  const photo = findPhoto(world.model, id);
  const response = await call("POST", `/e/${world.token}/photos/${id}/delete`, world.hostCookie);
  expect(response.status, action).toBe(photo ? 204 : 404);
  if (photo) removePhoto(world.model, photo);
  return action;
}

async function approveOne(world: World, random: Random): Promise<string> {
  const id = anyPhotoId(world, random);
  const action = `the host approves ${labelOf(world, id)}`;
  const photo = findPhoto(world.model, id);
  const isWaiting = photo !== undefined && !photo.isApproved;
  const response = await call("POST", `/host/events/${world.eventId}/review/${id}/approve`, world.hostCookie);
  expect(response.status, action).toBe(isWaiting ? 303 : 404);
  if (photo) photo.isApproved = true;
  return action;
}

async function approveEveryPhoto(world: World): Promise<string> {
  const response = await call("POST", `/host/events/${world.eventId}/review/all/approve`, world.hostCookie);
  expect(response.status).toBe(303);
  for (const photo of world.model.photos) photo.isApproved = true;
  return "the host approves every photo";
}

async function switchApproval(world: World): Promise<string> {
  const needsApproval = !world.model.needsApproval;
  const response = await postForm(`/host/events/${world.eventId}/approval`, world.hostCookie, { approval: needsApproval ? "1" : "0" });
  expect(response.status).toBe(303);
  world.model.needsApproval = needsApproval;
  return `the host turns approval ${needsApproval ? "on" : "off"}`;
}

async function makeAlbum(world: World): Promise<string> {
  const response = await postJson(`/e/${world.token}/albums`, world.hostCookie, { name: "Dinner" });
  expect(response.status).toBe(201);
  const { id } = (await response.json()) as { id: number };
  world.model.albums.push(id);
  return `the host makes album ${id}`;
}

async function deleteAlbum(world: World, random: Random): Promise<string> {
  const album = anyAlbum(world, random);
  if (album === null) return "skipped removing an album";
  const isThere = world.model.albums.includes(album);
  const response = await call("POST", `/e/${world.token}/albums/${album}/delete`, world.hostCookie);
  expect(response.status).toBe(isThere ? 204 : 404);
  if (isThere) removeAlbum(world.model, album);
  return `the host removes album ${album}`;
}

async function moveToAlbum(world: World, random: Random): Promise<string> {
  const id = anyPhotoId(world, random);
  const album = anyAlbum(world, random);
  const action = `the host moves ${labelOf(world, id)}${albumLabel(album) || " out of its album"}`;
  const photo = findPhoto(world.model, id);
  const canMove = photo !== undefined && (album === null || world.model.albums.includes(album));
  const response = await postJson(`/e/${world.token}/photos/${id}/album`, world.hostCookie, { album });
  expect(response.status, action).toBe(canMove ? 200 : 404);
  if (canMove) photo.album = album;
  return action;
}

function revealForm(reveal: Reveal): Record<string, string> {
  if (reveal === "past") return { reveal: "at", reveal_at: String(Date.now() - HOUR) };
  if (reveal === "future") return { reveal: "at", reveal_at: String(Date.now() + HOUR) };
  return { reveal };
}

async function changeReveal(world: World, random: Random): Promise<string> {
  const reveal = pick(random, REVEALS);
  const response = await postForm(`/host/events/${world.eventId}/reveal`, world.hostCookie, revealForm(reveal));
  expect(response.status).toBe(303);
  world.model.reveal = reveal;
  return `the host sets the reveal to ${reveal}`;
}

async function payForNextTier(world: World): Promise<string> {
  if (world.isUpgraded) return "skipped an upgrade, already paid";
  const session = { id: `cs_random_${world.eventId}`, amount_total: 500, currency: "usd", payment_status: "paid", metadata: { event_id: String(world.eventId), plan: NEXT_TIER.plan } };
  const body = JSON.stringify({ type: "checkout.session.completed", data: { object: session } });
  const timestamp = Math.floor(Date.now() / 1000);
  const encode = (text: string) => new TextEncoder().encode(text);
  const key = await crypto.subtle.importKey("raw", encode("whsec_test_stub"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = toHex(await crypto.subtle.sign("HMAC", key, encode(`${timestamp}.${body}`)));
  const response = await exports.default.fetch(`${ORIGIN}/stripe/webhook`, { method: "POST", headers: { "stripe-signature": `t=${timestamp},v1=${signature}` }, body });
  expect(response.status).toBe(204);
  upgrade(world.model, NEXT_TIER.guests);
  world.isUpgraded = true;
  return `the host pays for ${NEXT_TIER.guests} guests`;
}

async function makeNewLink(world: World): Promise<string> {
  const oldToken = world.token;
  expect((await call("POST", `/host/events/${world.eventId}/revoke`, world.hostCookie)).status).toBe(303);
  const event = await env.DB.prepare("SELECT share_token FROM events WHERE id = ?").bind(world.eventId).first<{ share_token: string }>();
  world.token = event!.share_token;
  const anyPhoto = world.model.photos[0]?.id ?? crypto.randomUUID();
  for (const guest of [...world.contributors, world.onlyLooks]) {
    expect((await call("GET", `/e/${oldToken}/photos/${anyPhoto}/thumb`, guest.cookie)).status, `${guest.name} on the old link`).toBe(404);
    const page = await call("GET", `/e/${world.token}`, `guest_name=${guest.name}; guest_event_${world.eventId}=${guest.id}`);
    await page.body?.cancel();
    const cookies = page.headers.getSetCookie().map((cookie) => cookie.split(";")[0]);
    guest.cookie = [`guest_name=${guest.name}`, `guest_event_${world.eventId}=${guest.id}`, ...cookies].join("; ");
  }
  return "the host makes a new link and the guests open it";
}

const UPLOAD: Action = { name: "upload", weight: 16, run: upload };
const ACTIONS: Action[] = [
  UPLOAD,
  { name: "claim a known file", weight: 6, run: claimKnown },
  { name: "guest delete", weight: 10, run: guestDeletes },
  { name: "host delete", weight: 2, run: hostDeletes },
  { name: "approve", weight: 4, run: approveOne },
  { name: "approve all", weight: 2, run: approveEveryPhoto },
  { name: "switch approval", weight: 4, run: switchApproval },
  { name: "make album", weight: 4, run: makeAlbum },
  { name: "remove album", weight: 4, run: deleteAlbum },
  { name: "move to album", weight: 4, run: moveToAlbum },
  { name: "change reveal", weight: 4, run: changeReveal },
  { name: "upgrade", weight: 3, run: payForNextTier },
  { name: "new link", weight: 1, run: makeNewLink },
];
const WEIGHTED_ACTIONS = ACTIONS.flatMap((action) => Array.from({ length: action.weight }, () => action));

const uniqueSorted = (ids: Iterable<string>) => [...new Set(ids)].sort();

async function openFiles(world: World, cookie: string): Promise<string[]> {
  const ids = [...world.model.photos.map((photo) => photo.id), ...world.model.deletedIds.slice(-2)];
  const opened = await Promise.all(
    ids.map(async (id) => {
      const response = await call("GET", `/e/${world.token}/photos/${id}/original`, cookie);
      await response.body?.cancel();
      return response.status === 200 ? [id] : [];
    }),
  );
  return opened.flat().sort();
}

async function gridIds(world: World, cookie: string): Promise<string[]> {
  const page = await (await call("GET", `/e/${world.token}`, cookie)).text();
  return uniqueSorted(Array.from(page.matchAll(/class="open" data-id="([0-9a-f-]{36})"/g), (match) => match[1]!));
}

async function slideshowIds(world: World, cookie: string): Promise<string[]> {
  const feed = (await (await call("GET", `/e/${world.token}/slideshow/photos`, cookie)).json()) as { ids: string[] };
  return feed.ids.sort();
}

// A name in the zip ends with the first 8 characters of the photo's id.
async function zipIds(world: World, cookie: string): Promise<string[]> {
  const zip = await (await call("GET", `/e/${world.token}/photos.zip`, cookie)).arrayBuffer();
  const names = new TextDecoder("latin1").decode(zip).matchAll(/-([0-9a-f]{8})\.jpg/g);
  const allIds = [...world.model.photos.map((photo) => photo.id), ...world.model.deletedIds];
  return uniqueSorted(Array.from(names, (match) => allIds.find((id) => id.startsWith(match[1]!)) ?? `unknown ${match[1]}`));
}

async function checkViewer(world: World, name: string, viewer: Viewer, cookie: string): Promise<void> {
  const expected: Surfaces = expectedSurfaces(world.model, viewer);
  const [files, grid, slideshow, zip] = await Promise.all([openFiles(world, cookie), gridIds(world, cookie), slideshowIds(world, cookie), zipIds(world, cookie)]);
  expect({ files, grid, slideshow, zip }, `what ${name} sees`).toEqual({ files: expected.files, grid: expected.grid, slideshow: expected.downloads, zip: expected.downloads });
}

async function checkStorage({ eventId, model }: World): Promise<void> {
  const [rows, stored] = await Promise.all([
    env.DB.prepare("SELECT id, album_id FROM photos WHERE event_id = ? ORDER BY id").bind(eventId).all(),
    env.PHOTOS.list({ prefix: `events/${eventId}/` }),
  ]);
  const photos = [...model.photos].sort((a, b) => (a.id < b.id ? -1 : 1));
  expect(rows.results, "the photos saved and their albums").toEqual(photos.map(({ id, album }) => ({ id, album_id: album })));
  expect(stored.objects.map((file) => file.key), "the files kept").toEqual(photos.flatMap(({ id }) => [`events/${eventId}/${id}/original`, `events/${eventId}/${id}/thumb`]));
}

async function checkWorld(world: World): Promise<void> {
  const guests = [...world.contributors, world.onlyLooks];
  await Promise.all([
    checkStorage(world),
    checkViewer(world, "the host", { kind: "host" }, world.hostCookie),
    ...guests.map((guest) => checkViewer(world, guest.name, { kind: "guest", id: guest.id }, guest.cookie)),
  ]);
}

async function runSeed(seed: number): Promise<void> {
  const random = generator(seed);
  const world = await makeWorld(seed, random);
  const log: string[] = [];
  let current = "";
  try {
    for (let step = 1; step <= STEPS; step++) {
      const action = step === 1 ? UPLOAD : pick(random, WEIGHTED_ACTIONS);
      current = action.name;
      log.push(`${step}. ${await action.run(world, random)}`);
      current = "";
      await checkWorld(world);
    }
  } catch (error) {
    const failedDuring = current ? `\nFailed during: ${current}` : "";
    const problem = error instanceof Error ? error.message : String(error);
    throw new Error(`${problem}\n\nSeed ${seed}. What happened:\n${log.join("\n")}${failedDuring}`, { cause: error });
  }
}

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}"));
});
afterEach(() => vi.restoreAllMocks());

describe("photos and albums after random actions by three guests and the host", () => {
  const seeds = Array.from({ length: RUNS }, (_, i) => FIRST_SEED + i);
  it.each(seeds)("shows each person exactly the photos they may see, seed %i", (seed) => runSeed(seed), RUN_TIMEOUT_MS);
});
