import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const OPEN = "a1".repeat(16);
const LOCKED = "b2".repeat(16);
const INVITE = "c3".repeat(16);

async function makeEvent(name: string, token: string, extra = "") {
  await env.DB.prepare(`INSERT INTO events (host_email, name, event_date, share_token, created_at${extra ? ", " + extra.split("=")[0] : ""}) VALUES (?, ?, ?, ?, ?${extra ? ", " + extra.split("=")[1] : ""})`)
    .bind("preview@example.com", name, "2026-06-01", token, Date.now())
    .run();
}

function tags(page: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const m of page.matchAll(/<meta (?:property|name)="((?:og|twitter):[a-z_]+)" content="([^"]*)"/g)) found[m[1]!] = m[2]!;
  return found;
}

const getPage = async (token: string) => (await exports.default.fetch(`${ORIGIN}/e/${token}`)).text();

describe("link previews", () => {
  it("names an open event and uses the static app image", async () => {
    await makeEvent("Sam & Jo", OPEN);
    const found = tags(await getPage(OPEN));
    expect(found["og:title"]).toBe("Sam &#38; Jo");
    expect(found["og:description"]).toBe("Add your photos to Sam &#38; Jo");
    expect(found["og:image"]).toMatch(/\/preview\.png$/);
    expect(found["twitter:card"]).toBe("summary_large_image");
    expect(found["twitter:title"]).toBe(found["og:title"]);
  });

  it("names a password event", async () => {
    await makeEvent("Locked Party", LOCKED, "password_hash='x'");
    await env.DB.prepare("UPDATE events SET password_salt = 's' WHERE share_token = ?").bind(LOCKED).run();
    const found = tags(await getPage(LOCKED));
    expect(found["og:title"]).toBe("Locked Party");
    expect(found["og:description"]).toBe("Add your photos to Locked Party");
    expect(found["og:image"]).toMatch(/\/preview\.png$/);
  });

  it("keeps an invite-only event's name out of the preview", async () => {
    await makeEvent("Secret Party", INVITE, "invite_only=1");
    const page = await getPage(INVITE);
    expect(page).not.toContain("Secret Party");
    expect(tags(page)["og:title"]).toBe("everyone.camera");
    expect(tags(page)["og:image"]).toMatch(/\/preview\.png$/);
  });

  it("never puts a photo URL in a preview tag", async () => {
    for (const token of [OPEN, LOCKED, INVITE]) {
      for (const value of Object.values(tags(await getPage(token)))) expect(value).not.toContain("/photos/");
    }
  });

  it("gives the landing page its own preview", async () => {
    const found = tags(await (await exports.default.fetch(`${ORIGIN}/`)).text());
    expect(found["og:title"]).toContain("everyone.camera");
    expect(found["og:image"]).toMatch(/\/preview\.png$/);
  });

  it("serves the preview image as a 1200x630 PNG from our own origin", async () => {
    const res = await exports.default.fetch(`${ORIGIN}/preview.png`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    const bytes = new DataView(await res.arrayBuffer());
    expect(bytes.getUint32(16)).toBe(1200);
    expect(bytes.getUint32(20)).toBe(630);
  });

  it("shows no event name for an unknown link", async () => {
    const res = await exports.default.fetch(`${ORIGIN}/e/${"9".repeat(32)}`);
    expect(res.status).toBe(404);
    expect(tags(await res.text())).toEqual({});
  });
});
