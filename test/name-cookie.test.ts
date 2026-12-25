import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { GUEST_NAME_MAX } from "../src/core/event";
import { signedGuestCookie } from "./guest-cookie";

const TOKEN = "ce".repeat(16);
const YEAR_S = 365 * 24 * 60 * 60;

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Party', '2099-01-01', ?, ?)").bind(TOKEN, Date.now()).run();
});

async function nameCookies(path: string, cookie: string): Promise<string[]> {
  const page = await exports.default.fetch(`https://example.com/e/${TOKEN}${path}`, { headers: { cookie } });
  expect(page.status).toBe(200);
  return page.headers.getSetCookie().filter((set) => set.startsWith("guest_name="));
}

// Safari forgets a cookie the page wrote after 7 days, but keeps one the server sent.
describe("the guest's name", () => {
  it("is kept for a year by the server each time they open the event", async () => {
    const name = encodeURIComponent("Zoë; O’Hara");
    expect(await nameCookies("", `guest_name=${name}`)).toEqual([`guest_name=${name}; Path=/; Max-Age=${YEAR_S}; Secure; SameSite=Lax`]);
  });

  it("is kept as soon as they add a photo, even on their first visit", async () => {
    const askWhetherKnown = async (cookie: string) =>
      exports.default.fetch(`https://example.com/e/${TOKEN}/photos/known`, { method: "POST", headers: { cookie: `${cookie}; ${await signedGuestCookie(TOKEN, crypto.randomUUID())}`, "content-type": "application/json" }, body: JSON.stringify({ hash: "ab".repeat(32), album: "" }) });
    const nameIn = (response: Response) => response.headers.getSetCookie().filter((set) => set.startsWith("guest_name="));
    const kept = [`guest_name=Ana; Path=/; Max-Age=${YEAR_S}; Secure; SameSite=Lax`];
    expect(nameIn(await askWhetherKnown("guest_name=Ana"))).toEqual(kept);
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, content_hash) SELECT ?, id, 'Bo', 'image/jpeg', 1, ? FROM events WHERE share_token = ?")
      .bind(crypto.randomUUID(), "ab".repeat(32), TOKEN)
      .run();
    const known = await askWhetherKnown("guest_name=Ana");
    expect(await known.clone().json()).toMatchObject({ known: true });
    expect(nameIn(known)).toEqual(kept);
    expect(nameIn(await askWhetherKnown(""))).toEqual([]);
  });

  it("stays readable by the page, which has to be able to change it", async () => {
    const [cookie] = await nameCookies("", "guest_name=Ana");
    expect(cookie).toBeDefined();
    expect(cookie).not.toContain("HttpOnly");
  });

  it.each([
    ["there is none", "", ""],
    ["it is blank", "", "guest_name=%20"],
    ["it is broken", "", "guest_name=%E0%A4"],
    ["it is too long", "", `guest_name=${"a".repeat(GUEST_NAME_MAX + 1)}`],
    ["the page only asks for more photos", "?fragment=1", "guest_name=Ana"],
  ])("is left alone when %s", async (_when, path, cookie) => {
    expect(await nameCookies(path, cookie)).toEqual([]);
  });
});
