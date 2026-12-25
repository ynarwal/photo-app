import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { signedGuestCookie } from "./guest-cookie";
import { imageOfSize } from "./fake-images";

const ORIGIN = "https://example.com";
const HOST = "host@example.com";
const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

async function sha(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function setup(token: string) {
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind(HOST, "Party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await sha("report-host"), HOST, Date.now() + 3600_000)
    .run();
  const body = new FormData();
  body.append("original", jpeg(7));
  body.append("thumb", jpeg(3));
  const ownerCookie = `guest_name=Ann; ${await signedGuestCookie(token, crypto.randomUUID())}`;
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: ownerCookie } });
  const id = ((await res.json()) as { id: string }).id;
  return { eventId: event!.id, id, ownerCookie };
}

async function guestCookie(token: string, name: string) {
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: `guest_name=${name}` } });
  await res.text();
  return `guest_name=${name}; ${(res.headers.get("set-cookie") ?? "").split(";")[0]}`;
}

const report = (token: string, id: string, cookie: string) =>
  exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/report`, { method: "POST", headers: { cookie } });

const reportCount = async (id: string) =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM photo_reports WHERE photo_id = ?").bind(id).first<{ n: number }>())!.n;

describe("reporting a photo", () => {
  it("records one report per guest and keeps the photo visible", async () => {
    const token = "d1".repeat(16);
    const { id } = await setup(token);
    const bob = await guestCookie(token, "Bob");
    expect((await report(token, id, bob)).status).toBe(204);
    expect((await report(token, id, bob)).status).toBe(204);
    expect(await reportCount(id)).toBe(1);
    const cy = await guestCookie(token, "Cy");
    expect((await report(token, id, cy)).status).toBe(204);
    expect(await reportCount(id)).toBe(2);
    const thumb = await exports.default.fetch(`${ORIGIN}/e/${token}/photos/${id}/thumb`, { headers: { cookie: bob } });
    expect(thumb.status).toBe(200);
  });

  it("refuses the photo's own uploader", async () => {
    const token = "d2".repeat(16);
    const { id, ownerCookie } = await setup(token);
    expect((await report(token, id, ownerCookie)).status).toBe(400);
    expect(await reportCount(id)).toBe(0);
  });

  it("needs a name and a photo in this event", async () => {
    const token = "d3".repeat(16);
    const other = "d4".repeat(16);
    const { id } = await setup(token);
    await setup(other);
    expect((await report(token, id, "")).status).toBe(403);
    const bob = await guestCookie(other, "Bob");
    expect((await report(other, id, bob)).status).toBe(404);
    expect(await reportCount(id)).toBe(0);
  });

  it("shows the host reported photos until they keep or delete them", async () => {
    const token = "d5".repeat(16);
    const { eventId, id } = await setup(token);
    const host = "session=report-host";
    const hostPage = async () => (await exports.default.fetch(`${ORIGIN}/host/events/${eventId}`, { headers: { cookie: host } })).text();
    expect(await hostPage()).not.toContain("Reported by guests");
    const bob = await guestCookie(token, "Bob");
    await report(token, id, bob);
    expect(await hostPage()).toContain("Reported by guests (1)");
    expect(await hostPage()).toContain("Reported by 1 guest</small>");

    const page = await hostPage();
    expect(page).not.toContain(`<form method="post" action="/host/events/${eventId}/reports/${id}/delete">`);
    expect(page).toContain(`class="danger delete-pending" data-action="/host/events/${eventId}/reports/${id}/delete"`);
    expect(page).toContain(`<dialog id="review-delete-sheet"`);
    expect(page).toContain(`<dialog id="review-sheet"`);
    expect(page).toContain(`data-host-base="/host/events/${eventId}/"`);
    expect(page).toContain(`class="view-pending" data-id="${id}" data-name="Ann" data-list="reports" aria-label="View photo by Ann"`);

    const act = (action: string, cookie: string) =>
      exports.default.fetch(`${ORIGIN}/host/events/${eventId}/reports/${id}/${action}`, { method: "POST", headers: { cookie }, redirect: "manual" });
    expect((await act("keep", "")).status).toBe(302);
    expect((await act("keep", host)).status).toBe(303);
    expect(await hostPage()).not.toContain("Reported by guests");
    expect((await report(token, id, bob)).status).toBe(204);
    expect(await hostPage()).not.toContain("Reported by guests");

    await report(token, id, await guestCookie(token, "Cy"));
    expect(await hostPage()).toContain("Reported by guests (1)");
    expect((await act("delete", host)).status).toBe(303);
    expect(await env.DB.prepare("SELECT 1 FROM photos WHERE id = ?").bind(id).first()).toBeNull();
    expect(await reportCount(id)).toBe(0);
  });
});

it("tells the host how many guests reported each photo", async () => {
  const token = "da".repeat(16);
  const { eventId, id } = await setup(token);
  await report(token, id, await guestCookie(token, "Bob"));
  await report(token, id, await guestCookie(token, "Cy"));
  const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${eventId}`, { headers: { cookie: "session=report-host" } })).text();
  expect(page).toContain("Reported by guests (1)");
  expect(page).toContain("Reported by 2 guests</small>");
});

it("is refused from someone who has a name but never opened the event page", async () => {
  const token = "d9".repeat(16);
  const { id } = await setup(token);
  expect((await report(token, id, "guest_name=Bob")).status).toBe(403);
  expect(await reportCount(id)).toBe(0);
});
