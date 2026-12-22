import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { leavesPage } from "../src/features/host-event-page/client/_host-page";

const ORIGIN = "https://example.com";

async function signIn(email: string): Promise<string> {
  const token = crypto.randomUUID();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + 3600_000).run();
  return `session=${token}`;
}

async function makeEvent(host: string, plan = "free") {
  const token = crypto.randomUUID().replace(/-/g, "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, 'Party', '2026-06-01', ?, ?, ?) RETURNING id")
    .bind(host, token, Date.now(), plan)
    .first<{ id: number }>();
  const photo = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?)").bind(photo, row!.id, Date.now()).run();
  await env.PHOTOS.put(`events/${row!.id}/${photo}/original`, "jpeg");
  return { id: row!.id, token };
}

const deleteEvent = (id: number, cookie: string) => exports.default.fetch(`${ORIGIN}/host/events/${id}/delete`, { method: "POST", headers: { cookie }, redirect: "manual" });
const filesOf = async (id: number) => (await env.PHOTOS.list({ prefix: `events/${id}/` })).objects.length;
const photosOf = async (id: number) => (await env.DB.prepare("SELECT id FROM photos WHERE event_id = ?").bind(id).all()).results.length;
const settings = async (id: number, cookie: string) => (await exports.default.fetch(`${ORIGIN}/host/events/${id}/settings`, { headers: { cookie } })).text();

describe("a host deleting an event", () => {
  it("removes its rows and files, stops the link, and leaves their other events", async () => {
    const cookie = await signIn("delete@example.com");
    const gone = await makeEvent("delete@example.com");
    const stays = await makeEvent("delete@example.com");

    const res = await deleteEvent(gone.id, cookie);

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/host");
    expect(res.headers.get("set-cookie")).toContain("event_deleted=1; Path=/host;");
    expect(await photosOf(gone.id)).toBe(0);
    expect(await filesOf(gone.id)).toBe(0);
    expect((await exports.default.fetch(`${ORIGIN}/e/${gone.token}`)).status).toBe(404);
    expect((await deleteEvent(gone.id, cookie)).status).toBe(404);
    expect(await photosOf(stays.id)).toBe(1);
    expect(await filesOf(stays.id)).toBe(1);
  });

  it("is refused for another host's event", async () => {
    const event = await makeEvent("delete-owner@example.com");
    expect((await deleteEvent(event.id, await signIn("delete-other@example.com"))).status).toBe(404);
    expect(await photosOf(event.id)).toBe(1);
    expect(await filesOf(event.id)).toBe(1);
  });

  it("goes to the event list instead of saving in the background, which can't show a deleted event", async () => {
    const cookie = await signIn("delete-leaves@example.com");
    const { id } = await makeEvent("delete-leaves@example.com");
    expect(await settings(id, cookie)).toContain(`<form method="post" action="/host/events/${id}/delete" class="delete-event">`);
    for (const form of ["extend", "revoke", "details", "delete-event"]) expect(leavesPage([form]), form).toBe(true);
    expect(leavesPage(["protect"])).toBe(false);
  });

  it("asks first, and mentions the payment only on a paid event", async () => {
    const cookie = await signIn("delete-ask@example.com");
    const free = await settings((await makeEvent("delete-ask@example.com")).id, cookie);
    const paid = await settings((await makeEvent("delete-ask@example.com", "guests_50")).id, cookie);
    for (const page of [free, paid]) {
      expect(page).toContain('data-sheet="delete-event-sheet"');
      expect(page).toContain("Every photo is deleted for good and the link stops working. This can’t be undone");
    }
    expect(free).not.toContain("isn’t refunded");
    expect(paid).toContain("What you paid for this event isn’t refunded");
  });
});
