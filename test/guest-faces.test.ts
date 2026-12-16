import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const GID_1 = "11111111-1111-1111-1111-111111111111";
const GID_2 = "22222222-2222-2222-2222-222222222222";

async function makeEvent(token: string, faces: boolean) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, faces_enabled) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind("gf@example.com", "Party", "2026-06-01", token, Date.now(), faces ? 1 : 0)
    .first<{ id: number }>();
  return row!.id;
}

const cookie = (token: string, gid: string | null) => `guest_name=Bob${gid ? `; guest_id_${token}=${gid}` : ""}`;

const optIn = (token: string, gid: string | null, body: unknown) =>
  exports.default.fetch(`${ORIGIN}/e/${token}/faces`, {
    method: "POST",
    headers: { cookie: cookie(token, gid), "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const page = async (token: string, gid: string) =>
  (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: cookie(token, gid) } })).text();

const count = async (id: number) =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM face_optins WHERE event_id = ?").bind(id).first<{ n: number }>())!.n;

describe("guest opt-in to photos I'm in", () => {
  it("shows no opt-in and refuses the route when the host has not turned it on", async () => {
    const token = "a".repeat(32);
    const id = await makeEvent(token, false);
    expect(await page(token, GID_1)).not.toContain("optin-switch");
    const res = await optIn(token, GID_1, { optin: true });
    expect(res.status).toBe(404);
    expect(await count(id)).toBe(0);
  });

  it("lets a guest opt in and out, remembered per guest", async () => {
    const token = "b".repeat(32);
    const id = await makeEvent(token, true);
    expect(await page(token, GID_1)).toContain('id="optin-switch"');
    expect(await page(token, GID_1)).not.toMatch(/id="optin-switch" checked/);

    expect((await optIn(token, GID_1, { optin: true })).status).toBe(204);
    expect((await optIn(token, GID_1, { optin: true })).status).toBe(204);
    expect(await count(id)).toBe(1);
    expect(await page(token, GID_1)).toMatch(/id="optin-switch" checked/);
    expect(await page(token, GID_2)).not.toMatch(/id="optin-switch" checked/);

    expect((await optIn(token, GID_2, { optin: false })).status).toBe(204);
    expect(await count(id)).toBe(1);

    expect((await optIn(token, GID_1, { optin: false })).status).toBe(204);
    expect(await count(id)).toBe(0);
    expect(await page(token, GID_1)).not.toMatch(/id="optin-switch" checked/);
  });

  it("rejects bad input and guests without an id", async () => {
    const token = "c".repeat(32);
    const id = await makeEvent(token, true);
    expect((await optIn(token, null, { optin: true })).status).toBe(403);
    expect((await optIn(token, GID_1, { optin: "yes" })).status).toBe(400);
    expect((await optIn(token, GID_1, null)).status).toBe(400);
    expect(await count(id)).toBe(0);
  });

  it("puts the switch and its own script in the Your name sheet, from the faces part", async () => {
    const token = "f".repeat(32);
    await makeEvent(token, true);
    const html = await page(token, GID_1);
    const sheet = html.slice(html.indexOf('<dialog id="me-sheet"'), html.indexOf("</dialog>", html.indexOf('<dialog id="me-sheet"')));
    expect(sheet).toContain(`<label class="switch-row" id="optin-row" data-token="${token}">`);
    expect(sheet).toMatch(/<script type="module" src="\/assets\/faces\.[0-9a-f]+\.js"><\/script>/);
  });

  it("does not let one event's link change another event's opt-in", async () => {
    const a = await makeEvent("d".repeat(32), true);
    const b = await makeEvent("e".repeat(32), true);
    await optIn("d".repeat(32), GID_1, { optin: true });
    await optIn("e".repeat(32), GID_1, { optin: false });
    expect(await count(a)).toBe(1);
    expect(await count(b)).toBe(0);
  });
});
