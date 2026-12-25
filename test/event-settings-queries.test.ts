import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { imageBytes } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
let TOKEN = "";
let counter = 0;

afterEach(() => vi.restoreAllMocks());

async function makeEvent(columns: string) {
  TOKEN = `f${++counter}`.padEnd(32, "0");
  await env.DB.prepare(`INSERT INTO events (host_email, name, event_date, share_token, created_at${columns}) VALUES ('h@example.com', 'Party', '2026-06-01', ?, ?${columns.replace(/[^,]+/g, "1")})`)
    .bind(TOKEN, Date.now())
    .run();
}

function queries() {
  const prepare = vi.spyOn(env.DB, "prepare");
  return () => prepare.mock.calls.map(([sql]) => sql);
}

describe("event settings come with the event row", () => {
  it("uploads without a separate settings query", async () => {
    await makeEvent(", approval_required");
    const guestId = await signedGuestCookie(TOKEN, crypto.randomUUID());
    const sqls = queries();
    const body = new FormData();
    body.append("original", new File([imageBytes("image/jpeg", [1, 2, 3])], "a.jpg", { type: "image/jpeg" }));
    body.append("thumb", new File([imageBytes("image/jpeg", [1])], "t.jpg", { type: "image/jpeg" }));
    const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/photos`, { method: "POST", headers: { cookie: `guest_name=Ann; ${guestId}` }, body });

    expect(res.status).toBe(201);
    expect(((await res.json()) as { pending: boolean }).pending).toBe(true);
    expect(sqls().some((sql) => /^SELECT just_me, approval_required FROM events/.test(sql))).toBe(false);
  });

  it("refuses guest uploads to a just-me event", async () => {
    await makeEvent(", just_me");
    const body = new FormData();
    body.append("original", new File([imageBytes("image/jpeg", [1])], "a.jpg", { type: "image/jpeg" }));
    const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/photos`, { method: "POST", headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(TOKEN, crypto.randomUUID())}` }, body });
    expect(res.status).toBe(403);
  });

  it("polls the slideshow with a single query", async () => {
    await makeEvent("");
    const sqls = queries();
    const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/slideshow/photos`);

    expect(res.status).toBe(200);
    const all = sqls();
    expect(all.filter((sql) => /reveal_mode/.test(sql))).toHaveLength(1);
    expect(all.some((sql) => /^SELECT (just_me|reveal_mode, reveal_at) FROM events WHERE id/.test(sql))).toBe(false);
  });

  it("shows the just-me hint on the slideshow page without an extra query", async () => {
    await makeEvent(", just_me");
    const sqls = queries();
    const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/slideshow`);

    expect(await res.text()).toContain("Scan to see the photos");
    expect(sqls().some((sql) => /^SELECT just_me FROM events/.test(sql))).toBe(false);
  });
});
