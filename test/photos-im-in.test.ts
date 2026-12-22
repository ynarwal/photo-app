import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { addSelfie, canAddSelfie, downloadLabel, isFound, parseSaved, placeBefore, progressText, resumeCheck, selfieProblem, storeName, uncheckedText } from "../src/features/faces/client/_photos-im-in";
import { selfieScore, toUnitLength } from "../src/features/faces/client/_matcher";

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
    expect(uncheckedText(1)).toBe("Couldn’t check 1 photo. Check your signal, then tap Photos I’m in to try again.");
    expect(uncheckedText(12)).toBe("Couldn’t check 12 photos. Check your signal, then tap Photos I’m in to try again.");
    expect(downloadLabel(7, true)).toBe("Download 7 found so far");
    expect(downloadLabel(7, false)).toBe("Download all 7");
    expect(downloadLabel(1, false)).toBe("Download the photo");
  });

  it("keeps found photos newest first, however they arrive", () => {
    const order = ["a", "b", "c", "d"];
    expect(placeBefore(order, [], "c")).toBeNull();
    expect(placeBefore(order, ["c"], "a")).toBe("c");
    expect(placeBefore(order, ["a", "c"], "b")).toBe("c");
    expect(placeBefore(order, ["a", "c"], "d")).toBeNull();
  });
});

describe("what the phone keeps between visits", () => {
  const face = new Float32Array([0.6, 0.8]);

  it("checks every photo the first time, newest first", () => {
    expect(resumeCheck({ checked: [], found: [] }, ["c", "b", "a"])).toEqual({ checked: [], found: [], toCheck: ["c", "b", "a"] });
  });

  it("picks up halfway, keeping what was found and checking only the rest", () => {
    const saved = { checked: ["d", "b"], found: ["b"] };
    expect(resumeCheck(saved, ["d", "c", "b", "a"])).toEqual({ checked: ["d", "b"], found: ["b"], toCheck: ["c", "a"] });
  });

  it("checks only photos added since the last visit", () => {
    const saved = { checked: ["b", "a"], found: ["a"] };
    expect(resumeCheck(saved, ["e", "d", "b", "a"]).toCheck).toEqual(["e", "d"]);
  });

  it("drops photos deleted or hidden since, from the found and the checked", () => {
    const saved = { checked: ["c", "b", "a"], found: ["c", "a"] };
    expect(resumeCheck(saved, ["b", "a"])).toEqual({ checked: ["b", "a"], found: ["a"], toCheck: [] });
  });

  it("checks again a photo that comes back after it was hidden", () => {
    const hidden = resumeCheck({ checked: ["b", "a"], found: ["a"] }, ["b"]);
    expect(resumeCheck(hidden, ["b", "a"])).toEqual({ checked: ["b"], found: [], toCheck: ["a"] });
  });

  it("never counts a found photo that wasn't checked", () => {
    expect(resumeCheck({ checked: [], found: ["a"] }, ["a"]).found).toEqual([]);
  });

  it("keeps each event in its own database", () => {
    expect(storeName(12)).toBe("photos-im-in-12");
    expect(storeName(12)).not.toBe(storeName(120));
  });

  it("reads back what it saved, and nothing else", () => {
    expect(parseSaved({ face, checked: ["a"], found: [] })).toEqual({ faces: [face], checked: ["a"], found: [] });
    expect(parseSaved(undefined)).toBeNull();
    expect(parseSaved({ face: [0.6, 0.8], checked: [], found: [] })).toBeNull();
    expect(parseSaved({ face: new Float32Array(0), checked: [], found: [] })).toBeNull();
    expect(parseSaved({ face, checked: [1], found: [] })).toBeNull();
    expect(parseSaved({ face, checked: [] })).toBeNull();
  });

  it("reads back one or two selfies' faces, and no more", () => {
    const glasses = new Float32Array([0.8, 0.6]);
    expect(parseSaved({ faces: [face, glasses], checked: [], found: [] })).toEqual({ faces: [face, glasses], checked: [], found: [] });
    expect(parseSaved({ faces: [face], checked: [], found: [] })).toEqual({ faces: [face], checked: [], found: [] });
    expect(parseSaved({ faces: [], checked: [], found: [] })).toBeNull();
    expect(parseSaved({ faces: [face, glasses, face], checked: [], found: [] })).toBeNull();
    expect(parseSaved({ faces: [face, [0.8, 0.6]], checked: [], found: [] })).toBeNull();
  });
});

describe("a second selfie", () => {
  const plain = toUnitLength(new Float32Array([1, 0, 0]));
  const glasses = toUnitLength(new Float32Array([0, 1, 0]));

  it("finds a face that matches only the second selfie, and not one that matches neither", () => {
    const inGlasses = toUnitLength(new Float32Array([0.1, 1, 0]));
    const someoneElse = toUnitLength(new Float32Array([0, 0, 1]));
    expect(isFound(selfieScore([plain], inGlasses))).toBe(false);
    expect(isFound(selfieScore([plain, glasses], inGlasses))).toBe(true);
    expect(isFound(selfieScore([plain, glasses], someoneElse))).toBe(false);
    expect(selfieScore([plain, glasses], plain)).toBeCloseTo(1);
  });

  it("keeps the photos found and checks again only the ones not found yet", () => {
    const check = addSelfie({ faces: [plain], checked: ["d", "c", "b"], found: ["c"] }, glasses);
    expect(check).toEqual({ faces: [plain, glasses], checked: ["c"], found: ["c"] });
    expect(resumeCheck(check, ["e", "d", "c", "b", "a"])).toEqual({ checked: ["c"], found: ["c"], toCheck: ["e", "d", "b", "a"] });
  });

  it("is allowed once, so there are two selfies at most", () => {
    expect(canAddSelfie({ faces: [plain] })).toBe(true);
    expect(canAddSelfie({ faces: [plain, glasses] })).toBe(false);
  });
});

async function makeEvent(token: string, faces: boolean, justMe = false): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, faces_enabled, just_me) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id")
    .bind("pim@example.com", "Party", "2026-06-01", token, Date.now(), faces ? 1 : 0, justMe ? 1 : 0)
    .first<{ id: number }>();
  return row!.id;
}

const FORGET = /<script data-event="(\d+)">try \{ indexedDB\.deleteDatabase\("photos-im-in-" \+ document\.currentScript\.dataset\.event\); \} catch \{\}<\/script>/;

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

  it("offers a second selfie for people who wear glasses some of the time, hidden until there is a first", async () => {
    const token = "9".repeat(32);
    await makeEvent(token, true);
    const html = await page(token);
    expect(html).toContain('<div id="found-more" hidden>');
    expect(html).toContain("Wear glasses some of the time?");
    expect(html).toMatch(/<button type="button" id="found-add" class="secondary">\s*Add another selfie\s*<\/button>/);
  });

  it("waits until the guest has given their name, like the opt-in switch", async () => {
    const token = "4".repeat(32);
    await makeEvent(token, true);
    const html = await (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: `guest_id_${token}=${GID}` } })).text();
    expect(html).not.toContain('id="found-tab"');
    expect(html).not.toContain('id="selfie-sheet"');
  });

  it("comes to an open page once the guest gives their name", async () => {
    const token = "b".repeat(32);
    const id = await makeEvent(token, true);
    const visit = (path: string, cookie: string) => exports.default.fetch(`${ORIGIN}/e/${token}${path}`, { headers: { cookie } });
    const newGuest = `guest_id_${token}=${GID}`;
    const html = await (await visit("", newGuest)).text();
    expect(html).toMatch(new RegExp(`<script type="module" id="found-later" data-token="${token}" src="/assets/found-after-name\\.[0-9a-f]+\\.js"></script>`));
    expect(html).toMatch(FORGET);
    expect((await visit("/faces", newGuest)).status).toBe(403);

    const parts = await visit("/faces", `guest_name=Bob; ${newGuest}`);
    expect(parts.status).toBe(200);
    const named = await page(token);
    const tab = await parts.text();
    expect(tab).toContain('id="found-tab"');
    expect(tab).toContain(`data-event="${id}" data-opted="false"`);
    expect(tab).toContain('id="selfie-sheet"');
    expect(tab.match(/<script[^>]*src="[^"]+"/g)).toEqual([named.match(/<script[^>]*src="\/assets\/photos-im-in\.[^"]+"/)?.[0]]);
    expect(named).not.toContain("found-later");
  });

  it("never comes to a page whose host turned it off, or a Just me event", async () => {
    for (const [token, faces, justMe] of [["c".repeat(32), false, false], ["d".repeat(32), true, true]] as const) {
      await makeEvent(token, faces, justMe);
      const cookie = `guest_id_${token}=${GID}`;
      expect(await (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie } })).text()).not.toContain("found-later");
      expect((await exports.default.fetch(`${ORIGIN}/e/${token}/faces`, { headers: { cookie: `guest_name=Bob; ${cookie}` } })).status).toBe(404);
    }
  });

  it("is left out on a Just me event, where guests see only their own photos", async () => {
    const token = "3".repeat(32);
    await makeEvent(token, true, true);
    expect(await page(token)).not.toContain('id="found-tab"');
  });

  it("tells the tab's script which event it is in and whether the guest opted in, and keeps what the phone saved", async () => {
    const token = "5".repeat(32);
    const id = await makeEvent(token, true);
    const html = await page(token);
    expect(html).toContain(`data-event="${id}" data-opted="false"`);
    expect(html).not.toMatch(FORGET);
    await env.DB.prepare("INSERT INTO face_optins (event_id, guest_id, created_at) VALUES (?, ?, ?)").bind(id, GID, Date.now()).run();
    expect(await page(token)).toContain(`data-event="${id}" data-opted="true"`);
  });

  it("deletes what the phone kept for the event once the host turns it off", async () => {
    const token = "6".repeat(32);
    const id = await makeEvent(token, false);
    expect((await page(token)).match(FORGET)?.[1]).toBe(String(id));
  });

  it("deletes what the phone kept on a Just me event, where the tab isn't shown", async () => {
    const token = "7".repeat(32);
    const id = await makeEvent(token, true, true);
    expect((await page(token)).match(FORGET)?.[1]).toBe(String(id));
  });

  it("lets the browser run the delete under the page's security policy", async () => {
    const token = "8".repeat(32);
    await makeEvent(token, false);
    const response = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: `guest_name=Bob; guest_id_${token}=${GID}` } });
    const code = (await response.text()).match(FORGET)![0].replace(/^<script[^>]*>|<\/script>$/g, "");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
    const hash = btoa(String.fromCharCode(...new Uint8Array(digest)));
    expect(response.headers.get("content-security-policy")).toContain(`'sha256-${hash}'`);
  });
});
