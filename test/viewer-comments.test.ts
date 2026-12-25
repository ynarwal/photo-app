import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";
import { commentInitials, keyboardOffset, photoAlt } from "../src/core/comment-format";

const ORIGIN = "https://example.com";

async function viewerScript(page: string): Promise<string> {
  const url = /src="(\/assets\/viewer\.[0-9a-f]+\.js)"/.exec(page)![1]!;
  return (await exports.default.fetch(`${ORIGIN}${url}`)).text();
}

describe("keyboard offset", () => {
  it("is the space the keyboard takes below the visual viewport", () => {
    expect(keyboardOffset(800, { height: 500, offsetTop: 0 })).toBe(300);
    expect(keyboardOffset(800, { height: 500, offsetTop: 40 })).toBe(260);
  });

  it("is zero with no keyboard and never negative", () => {
    expect(keyboardOffset(800, { height: 800, offsetTop: 0 })).toBe(0);
    expect(keyboardOffset(800, { height: 810, offsetTop: 0 })).toBe(0);
  });
});

describe("comment initials", () => {
  it("uses the first letters of up to two words, in capitals", () => {
    expect(commentInitials("Nana Rose")).toBe("NR");
    expect(commentInitials("leo")).toBe("L");
    expect(commentInitials("  ana maria lopez ")).toBe("AM");
    expect(commentInitials("   ")).toBe("?");
  });
});

describe("comments API time", () => {
  it("returns when each comment was written", async () => {
    const token = "d1".repeat(16);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("host@example.com", "Party", "2026-06-01", token, Date.now())
      .run();
    const body = new FormData();
    body.append("original", new File([imageOfSize("image/jpeg", 7)], "a.jpg", { type: "image/jpeg" }));
    body.append("thumb", new File([imageOfSize("image/jpeg", 3)], "a.jpg", { type: "image/jpeg" }));
    const up = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
    const { id } = (await up.json()) as { id: string };
    const url = `${ORIGIN}/e/${token}/photos/${id}/comments`;
    const before = Date.now();
    const posted = await exports.default.fetch(url, {
      method: "POST",
      headers: { cookie: `guest_name=Bob; ${await signedGuestCookie(token, crypto.randomUUID())}`, "content-type": "application/json" },
      body: JSON.stringify({ body: "Hi" }),
    });
    expect(((await posted.json()) as { created_at: number }).created_at).toBeGreaterThanOrEqual(before);
    const listed = (await (await exports.default.fetch(url)).json()) as { comments: { created_at: number }[] };
    expect(listed.comments[0]!.created_at).toBeGreaterThanOrEqual(before);
  });
});

describe("viewer actions", () => {
  it("gives every action button an accessible name and a visible label", async () => {
    const token = "d2".repeat(16);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("host@example.com", "Party", "2026-06-01", token, Date.now())
      .run();
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Ann" } });
    const html = await res.text();
    const bar = html.slice(html.indexOf('id="viewer-bar"'));
    const actions = bar.slice(0, bar.indexOf('<dialog id="delete-sheet"')).match(/<(button|a)\b[^>]*>/g) ?? [];
    expect(actions.length).toBeGreaterThanOrEqual(4);
    for (const tag of actions) expect(tag).toMatch(/aria-label="[^"]+"/);
    for (const label of ["Comment", "Download", "Delete"]) expect(bar).toContain(`<span class="label">${label}</span>`);
    expect(bar).toContain('<span class="label" id="like-label">Likes</span>');
    expect(await viewerScript(html)).toContain('"1"?"Like":"Likes"');
    expect(bar).toContain('id="position"');
  });

  it("has a hidden comment character count that appears 50 characters before the limit", async () => {
    const token = "d3".repeat(16);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("host@example.com", "Party", "2026-06-01", token, Date.now())
      .run();
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Ann" } });
    const html = await res.text();
    expect(html).toContain('id="comment-chars" hidden');
    expect(html).toContain('maxlength="500"');
    const script = await viewerScript(html);
    const warning = /\.maxLength-(\w+)/.exec(script)![1]!;
    expect(script).toMatch(new RegExp(`[,;]${warning}=50[,;]`));
  });
});

describe("photoAlt", () => {
  it("names the guest and adds the time taken when known", () => {
    const at = new Date(2026, 5, 10, 21, 41).getTime();
    expect(photoAlt("John", at)).toMatch(/^Photo by John, 9:41\s?pm$/);
    expect(photoAlt("John", 0)).toBe("Photo by John");
  });

  it("is set from each tile's data-at by the shipped guest script", async () => {
    const token = "d4".repeat(16);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("host@example.com", "Party", "2026-06-01", token, Date.now())
      .run();
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Ann" } });
    const url = /src="(\/assets\/guest\.[0-9a-f]+\.js)"/.exec(await res.text())![1]!;
    const script = await (await exports.default.fetch(`${ORIGIN}${url}`)).text();
    expect(script).toMatch(/\.alt=[\w$]+\([\w$]+\.dataset\.name\?\?"",Number\([\w$]+\.dataset\.at\)\)/);
  });
});
