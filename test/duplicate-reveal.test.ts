import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageBytes, imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const ANN_ID = "aaaaaaaa-1111-1111-1111-111111111111";
const BOB_ID = "bbbbbbbb-2222-2222-2222-222222222222";

function call(method: string, path: string, cookie: string, body: BodyInit | null = null) {
  return exports.default.fetch(`${ORIGIN}${path}`, { method, headers: { cookie }, body, redirect: "manual" });
}

async function upload(token: string, cookie: string, bytes: number[]) {
  const body = new FormData();
  body.append("original", new File([imageBytes("image/jpeg", bytes)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 3)], "t.jpg", { type: "image/jpeg" }));
  const res = await call("POST", `/e/${token}/photos`, cookie, body);
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

async function setup(token: string, settings: string) {
  const row = await env.DB.prepare(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, ${settings}) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind("dup@example.com", "Party", "2026-06-01", token, Date.now(), settings === "approval_required" ? 1 : "never")
    .first<{ id: number }>();
  return { eventId: row!.id, ann: `guest_name=Ann; ${await signedGuestCookie(token, ANN_ID)}`, bob: `guest_name=Bob; ${await signedGuestCookie(token, BOB_ID)}` };
}

async function expectBobOnlySeesSharedPhoto(token: string, bob: string, shared: string, annOnly: string) {
  const mine = await (await call("GET", `/e/${token}?mine=1`, bob)).text();
  const grid = await (await call("GET", `/e/${token}`, bob)).text();
  for (const page of [mine, grid]) {
    expect(page).toContain(`/photos/${shared}/thumb`);
    expect(page).not.toContain(annOnly);
  }
  expect((await call("GET", `/e/${token}/photos/${shared}/thumb`, bob)).status).toBe(200);
  expect((await call("GET", `/e/${token}/photos/${annOnly}/thumb`, bob)).status).toBe(404);
  const slideshow = (await (await call("GET", `/e/${token}/slideshow/photos`, bob)).json()) as { ids: string[] };
  expect(slideshow.ids).toEqual([shared]);
}

describe("a duplicate upload stays in the second guest's own grid", () => {
  it("before the reveal", async () => {
    const token = "ab".repeat(16);
    const { eventId, ann, bob } = await setup(token, "reveal_mode");
    const annShared = await upload(token, ann, [1, 2, 3]);
    const annOnly = await upload(token, ann, [9, 9]);
    const bobShared = await upload(token, bob, [1, 2, 3]);
    expect(bobShared).toBe(annShared);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first<{ n: number }>();
    expect(count!.n).toBe(2);
    await expectBobOnlySeesSharedPhoto(token, bob, annShared, annOnly);
  });

  it("and deleting it as the second guest leaves the first guest's photo", async () => {
    const token = "ef".repeat(16);
    const { ann, bob } = await setup(token, "reveal_mode");
    const shared = await upload(token, ann, [1, 2, 3]);
    await upload(token, bob, [1, 2, 3]);
    expect((await call("POST", `/e/${token}/photos/${shared}/delete`, bob)).status).toBe(204);
    expect((await call("GET", `/e/${token}/photos/${shared}/thumb`, ann)).status).toBe(200);
    expect(await (await call("GET", `/e/${token}`, ann)).text()).toContain(`/photos/${shared}/thumb`);
    expect((await call("GET", `/e/${token}/photos/${shared}/thumb`, bob)).status).toBe(404);
  });

  it("while approval is required and the first copy is not approved", async () => {
    const token = "cd".repeat(16);
    const { ann, bob } = await setup(token, "approval_required");
    const annShared = await upload(token, ann, [1, 2, 3]);
    const annOnly = await upload(token, ann, [9, 9]);
    const bobShared = await upload(token, bob, [1, 2, 3]);
    expect(bobShared).toBe(annShared);
    const grid = await (await call("GET", `/e/${token}`, bob)).text();
    expect(grid).toContain(`/photos/${annShared}/thumb`);
    expect(grid).not.toContain(annOnly);
    expect((await call("GET", `/e/${token}/photos/${annShared}/thumb`, bob)).status).toBe(200);
    expect((await call("GET", `/e/${token}/photos/${annOnly}/thumb`, bob)).status).toBe(404);
  });
});
