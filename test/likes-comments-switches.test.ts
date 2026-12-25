import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { nameHint } from "../src/features/event-page/page";
import { signedGuestCookie } from "./guest-cookie";
import { imageBytes } from "./fake-images";

const ORIGIN = "https://example.com";
const EMAIL = "switches@example.com";
const HOST = "session=s-switches";
const GUEST = "guest_name=Ann";

async function hash(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const call = (method: string, path: string, cookie = GUEST, body: BodyInit | null = null) =>
  exports.default.fetch(`${ORIGIN}${path}`, { method, headers: { cookie }, body, redirect: "manual" });
const text = async (path: string, cookie = GUEST) => (await call("GET", path, cookie)).text();

async function makeEvent(token: string) {
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash("s-switches"), EMAIL, Date.now() + 3600_000).run();
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Party', '2026-06-01', ?, ?) RETURNING id").bind(EMAIL, token, Date.now()).first();
  return Number(row?.id);
}

async function upload(token: string, byte: number): Promise<string> {
  const body = new FormData();
  body.append("original", new File([imageBytes("image/jpeg", [byte, 2, 3])], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageBytes("image/jpeg", [byte])], "t.jpg", { type: "image/jpeg" }));
  const { id } = await (await call("POST", `/e/${token}/photos`, `${GUEST}; ${await signedGuestCookie(token, crypto.randomUUID())}`, body)).json<{ id: string }>();
  return id;
}

const setSwitch = (eventId: number, name: "likes" | "comments", isOn: boolean) =>
  call("POST", `/host/events/${eventId}/${name}`, HOST, new URLSearchParams(isOn ? { [name]: "1" } : {}));
const comment = async (token: string, photo: string) =>
  call("POST", `/e/${token}/photos/${photo}/comments`, `${GUEST}; ${await signedGuestCookie(token, crypto.randomUUID())}`, JSON.stringify({ body: "Lovely" }));

async function eventWithReactions(token: string) {
  const eventId = await makeEvent(token);
  const photo = await upload(token, 1);
  expect((await call("POST", `/e/${token}/photos/${photo}/like`)).status).toBe(200);
  expect((await comment(token, photo)).status).toBe(201);
  return { eventId, photo };
}

const settingRow = (page: string) => page.match(/data-sheet="reactions-sheet"[^>]*>.*?<span class="value">(.*?)<\/span>/s)?.[1];

describe("turning likes and comments off for an event", () => {
  it("starts with both on, and the host's settings say which are on", async () => {
    const token = "9a".repeat(16);
    const eventId = await makeEvent(token);
    const row = async () => settingRow(await text(`/host/events/${eventId}/settings`, HOST));
    expect(await row()).toBe("On");
    expect((await setSwitch(eventId, "comments", false)).status).toBe(303);
    expect(await row()).toBe("Likes only");
    await setSwitch(eventId, "likes", false);
    expect(await row()).toBe("Off");
    await setSwitch(eventId, "comments", true);
    expect(await row()).toBe("Comments only");
  });

  it("refuses likes when they are off and leaves comments working", async () => {
    const token = "9b".repeat(16);
    const { eventId, photo } = await eventWithReactions(token);
    await setSwitch(eventId, "likes", false);
    for (const method of ["GET", "POST", "DELETE"]) {
      const refused = await call(method, `/e/${token}/photos/${photo}/like`);
      expect([method, refused.status]).toEqual([method, 403]);
    }
    expect((await comment(token, photo)).status).toBe(201);
  });

  it("refuses comments when they are off and leaves likes working", async () => {
    const token = "9c".repeat(16);
    const { eventId, photo } = await eventWithReactions(token);
    await setSwitch(eventId, "comments", false);
    expect((await call("GET", `/e/${token}/photos/${photo}/comments`)).status).toBe(403);
    expect((await comment(token, photo)).status).toBe(403);
    expect((await call("POST", `/e/${token}/photos/${photo}/like`)).status).toBe(200);
  });

  it.each([
    { name: "a guest", cookie: GUEST },
    { name: "the host", cookie: HOST },
  ])("leaves the buttons, panel and most liked sort out of the page for $name", async ({ name, cookie }) => {
    const token = (name === "a guest" ? "9d" : "9e").repeat(16);
    const { eventId } = await eventWithReactions(token);
    const parts = { likes: ['id="like-full"', 'class="like"', 'id="liked-by"', 'id="likers-sheet"', 'value="liked"'], comments: ['id="comments-btn"', 'id="comments-panel"'] };
    const shown = async (marks: string[]) => {
      const page = await text(`/e/${token}`, cookie);
      return marks.filter((mark) => page.includes(mark));
    };
    expect(await shown([...parts.likes, ...parts.comments])).toEqual([...parts.likes, ...parts.comments]);
    await setSwitch(eventId, "likes", false);
    expect(await shown([...parts.likes, ...parts.comments])).toEqual(parts.comments);
    await setSwitch(eventId, "comments", false);
    expect(await shown([...parts.likes, ...parts.comments])).toEqual([]);
  });

  it("keeps what was there and shows it again when turned back on", async () => {
    const token = "9f".repeat(16);
    const { eventId, photo } = await eventWithReactions(token);
    await setSwitch(eventId, "likes", false);
    await setSwitch(eventId, "comments", false);
    await setSwitch(eventId, "likes", true);
    await setSwitch(eventId, "comments", true);
    expect(await (await call("GET", `/e/${token}/photos/${photo}/like`)).json()).toEqual({ names: ["Ann"] });
    expect(await (await call("GET", `/e/${token}/photos/${photo}/comments`)).json()).toMatchObject({ comments: [{ body: "Lovely" }] });
  });

  it("sorts by newest when a saved link still asks for most liked", async () => {
    const token = "8a".repeat(16);
    const { eventId, photo: liked } = await eventWithReactions(token);
    const newest = await upload(token, 9);
    await env.DB.prepare("UPDATE photos SET created_at = created_at + 1000 WHERE id = ?").bind(newest).run();
    const grid = async () => {
      const page = await text(`/e/${token}?fragment=1&sort=liked`);
      return { sort: page.match(/data-sort="(\w+)"/)?.[1], ids: [...page.matchAll(/class="open" data-id="([^"]+)"/g)].map((match) => match[1]) };
    };
    expect(await grid()).toEqual({ sort: "liked", ids: [liked, newest] });
    await setSwitch(eventId, "likes", false);
    expect(await grid()).toEqual({ sort: "newest", ids: [newest, liked] });
  });

  it("drops the most liked album and the host's counts", async () => {
    const token = "8b".repeat(16);
    const { eventId } = await eventWithReactions(token);
    expect(await text(`/e/${token}/albums`)).toContain("Most liked");
    const before = await text(`/host/events/${eventId}/stats`, HOST);
    expect(before).toContain('id="stat-likes"');
    expect(before).toContain('id="stat-comments"');
    await setSwitch(eventId, "likes", false);
    await setSwitch(eventId, "comments", false);
    expect(await text(`/e/${token}/albums`)).not.toContain("Most liked");
    const after = await text(`/host/events/${eventId}/stats`, HOST);
    expect(after).not.toContain('id="stat-likes"');
    expect(after).not.toContain('id="stat-comments"');
  });

  it("stops hidden likes and comments choosing the photo book's favourites", async () => {
    const token = "8c".repeat(16);
    const eventId = await makeEvent(token);
    const photos: string[] = [];
    for (let n = 0; n < 24; n++) photos.push(await upload(token, n + 20));
    for (const photo of photos.slice(2, 6)) await call("POST", `/e/${token}/photos/${photo}/like`);
    for (const photo of photos.slice(8, 12)) await comment(token, photo);
    const book = () => text(`/e/${token}/album`);
    expect(await book()).toContain("The photos with the most likes and comments");
    await setSwitch(eventId, "comments", false);
    expect(await book()).toContain("The photos with the most likes</p>");
    await setSwitch(eventId, "likes", false);
    const plain = await book();
    expect(plain).not.toContain("What everyone loved");
    expect(plain).toContain("as people add photos.");
  });

  it("tells guests what their name shows next to", () => {
    expect(nameHint({ likes: true, comments: true })).toBe("Your name shows next to your photos, likes and comments.");
    expect(nameHint({ likes: false, comments: true })).toBe("Your name shows next to your photos and comments.");
    expect(nameHint({ likes: true, comments: false })).toBe("Your name shows next to your photos and likes.");
    expect(nameHint({ likes: false, comments: false })).toBe("Your name shows next to your photos.");
  });
});
