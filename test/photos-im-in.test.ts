import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { isFound, placeBefore, progressText, selfieProblem } from "../src/features/faces/client/_photos-im-in";

const ORIGIN = "https://example.com";
const GID = "33333333-3333-3333-3333-333333333333";

describe("what the Photos I'm in tab decides", () => {
  it("takes a selfie with one face and says what is wrong with any other", () => {
    expect(selfieProblem(1)).toBeNull();
    expect(selfieProblem(0)).toBe("No face found. Try again with more light.");
    expect(selfieProblem(3)).toBe("Found 3 faces. Take one with only you in it.");
  });

  it("finds a photo at the trial's match score of 0.36 and not below it", () => {
    expect(isFound(0.36)).toBe(true);
    expect(isFound(0.9)).toBe(true);
    expect(isFound(0.359)).toBe(false);
    expect(isFound(-1)).toBe(false);
  });

  it("counts the photos checked, and says when there are none", () => {
    expect(progressText(120, 480)).toBe("Checked 120 of 480");
    expect(progressText(0, 0)).toBe("This event has no photos yet.");
  });

  it("keeps found photos newest first, however they arrive", () => {
    const order = ["a", "b", "c", "d"];
    expect(placeBefore(order, [], "c")).toBeNull();
    expect(placeBefore(order, ["c"], "a")).toBe("c");
    expect(placeBefore(order, ["a", "c"], "b")).toBe("c");
    expect(placeBefore(order, ["a", "c"], "d")).toBeNull();
  });
});

async function makeEvent(token: string, faces: boolean, justMe = false): Promise<void> {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, faces_enabled, just_me) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind("pim@example.com", "Party", "2026-06-01", token, Date.now(), faces ? 1 : 0, justMe ? 1 : 0)
    .run();
}

const page = async (token: string) => (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: `guest_name=Bob; guest_id_${token}=${GID}` } })).text();

describe("the Photos I'm in tab on the event page", () => {
  it("is not there when the host has not turned it on", async () => {
    const token = "1".repeat(32);
    await makeEvent(token, false);
    const html = await page(token);
    expect(html).not.toContain('id="found-tab"');
    expect(html).not.toContain('id="selfie-sheet"');
    expect(html).not.toMatch(/\/assets\/photos-im-in\./);
  });

  it("sits right after Mine, with a sheet that says the selfie stays on the phone", async () => {
    const token = "2".repeat(32);
    await makeEvent(token, true);
    const html = await page(token);
    const mine = html.indexOf('data-album="mine"');
    const tab = html.indexOf('id="found-tab"');
    expect(mine).toBeGreaterThan(-1);
    expect(tab).toBeGreaterThan(mine);
    expect(html.indexOf('id="albums-tab"')).toBeGreaterThan(tab);
    expect(html).toContain("Take a selfie to find your photos. Your phone does the matching. Your selfie isn’t uploaded or shared.");
    expect(html).toContain("about 15 MB");
    expect(html).toContain('capture="user"');
    expect(html).toMatch(/<script type="module" src="\/assets\/photos-im-in\.[0-9a-f]+\.js"><\/script>/);
    expect(html).toMatch(/data-worker="\/assets\/face-worker\.[0-9a-f]+\.js"/);
  });

  it("waits until the guest has given their name, like the opt-in switch", async () => {
    const token = "4".repeat(32);
    await makeEvent(token, true);
    const html = await (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: `guest_id_${token}=${GID}` } })).text();
    expect(html).not.toContain('id="found-tab"');
    expect(html).not.toContain('id="selfie-sheet"');
  });

  it("is left out on a Just me event, where guests see only their own photos", async () => {
    const token = "3".repeat(32);
    await makeEvent(token, true, true);
    expect(await page(token)).not.toContain('id="found-tab"');
  });
});
