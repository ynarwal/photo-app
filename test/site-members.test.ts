import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const MAIN = "https://example.com";
const ACME = "https://photos.acme.test";
const PAGE_VISIT = "text/html,application/xhtml+xml,*/*;q=0.8";

const ANN = "ann-members@example.com";
const BOB = "bob-members@example.com";
const CAT = "cat-members@example.com";
const DAN = "dan-members@example.com";
const EVE = "eve-members@example.com";
const FAY = "fay-members@example.com";

const ACME_NAME = "Acme launch party";
const ACME_TOKEN = "e1".repeat(16);
const ACME_PHOTO = "eeeeeeee-0000-0000-0000-000000000001";
const ANN_PERSONAL = "Ann personal wedding";
const ANN_PERSONAL_TOKEN = "e2".repeat(16);
const GLOBEX_NAME = "Globex offsite";
const GLOBEX_TOKEN = "e3".repeat(16);

let acmeId = 0;
let globexId = 0;
let acmeEvent = 0;
let annPersonal = 0;
let globexEvent = 0;
const cookies: Record<string, string> = {};

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string) {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(`tok-${email}`), email, Date.now() + 3600_000)
    .run();
  return `session=tok-${email}`;
}

async function makeSite(name: string, origin: string, members: string[]): Promise<number> {
  const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES (?, ?) RETURNING id").bind(name, Date.now()).first<{ id: number }>();
  const addMember = env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, ?)");
  await env.DB.batch([
    env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?, ?, 1)").bind(new URL(origin).hostname, site!.id),
    ...members.map((email) => addMember.bind(site!.id, email, Date.now())),
  ]);
  return site!.id;
}

async function makeEvent(host: string, name: string, token: string, siteId: number | null): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, site_id, plan) VALUES (?, ?, ?, ?, ?, ?, 'free') RETURNING id")
    .bind(host, name, "2026-06-01", token, Date.now(), siteId)
    .first<{ id: number }>();
  return row!.id;
}

function call(method: string, path: string, email: string, form: Record<string, string> = {}, origin = MAIN) {
  return exports.default.fetch(`${origin}${path}`, {
    method,
    headers: { cookie: cookies[email] ?? "", accept: PAGE_VISIT },
    body: method === "GET" ? null : new URLSearchParams(form),
    redirect: "manual",
  });
}

async function eventOf(id: number) {
  return env.DB.prepare("SELECT host_email, site_id, likes_enabled, plan FROM events WHERE id = ?").bind(id).first();
}

beforeAll(async () => {
  acmeId = await makeSite("Acme", ACME, [ANN, BOB]);
  globexId = await makeSite("Globex", "https://photos.globex-members.test", [CAT]);
  acmeEvent = await makeEvent(ANN, ACME_NAME, ACME_TOKEN, acmeId);
  annPersonal = await makeEvent(ANN, ANN_PERSONAL, ANN_PERSONAL_TOKEN, null);
  globexEvent = await makeEvent(CAT, GLOBEX_NAME, GLOBEX_TOKEN, globexId);
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, ?, ?, ?, 0)")
    .bind(ACME_PHOTO, acmeEvent, "Guest", "image/jpeg", Date.now())
    .run();
  for (const email of [ANN, BOB, CAT, DAN, EVE, FAY]) cookies[email] = await signIn(email);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a member of a company", () => {
  it("opens and manages an event another member created", async () => {
    const page = await call("GET", `/host/events/${acmeEvent}`, BOB);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(ACME_NAME);

    expect((await call("POST", `/host/events/${acmeEvent}/likes`, BOB, { likes: "0" })).status).toBe(303);
    expect(await eventOf(acmeEvent)).toMatchObject({ host_email: ANN, likes_enabled: 0 });

    expect((await call("POST", `/host/events/${acmeEvent}/review/${ACME_PHOTO}/approve`, BOB)).status).toBe(303);
    expect(await env.DB.prepare("SELECT approved FROM photos WHERE id = ?").bind(ACME_PHOTO).first()).toEqual({ approved: 1 });
  });

  it("sees the company's events in their list, but not another member's personal events", async () => {
    const list = await (await call("GET", "/host", BOB)).text();
    expect(list).toContain(ACME_NAME);
    expect(list).not.toContain(ANN_PERSONAL);
    expect(list).not.toContain(GLOBEX_NAME);
  });

  it("opens the company event's guest page on the main site as its host, where a guest is sent to the company's address", async () => {
    const asMember = await call("GET", `/e/${ACME_TOKEN}`, BOB);
    expect(asMember.status).toBe(200);
    expect(await asMember.text()).toContain(ACME_NAME);

    const asStranger = await call("GET", `/e/${ACME_TOKEN}`, DAN);
    expect(asStranger.status).toBe(302);
    expect(asStranger.headers.get("location")).toBe(`${ACME}/e/${ACME_TOKEN}`);
  });

  it("can't reach another member's personal event or another company's event", async () => {
    for (const id of [annPersonal, globexEvent]) {
      const res = await call("GET", `/host/events/${id}`, BOB);
      expect(res.status).toBe(404);
      expect(await res.text()).not.toMatch(new RegExp(`${ANN_PERSONAL}|${GLOBEX_NAME}`));
    }
    expect((await call("POST", `/host/events/${globexEvent}/likes`, BOB, { likes: "0" })).status).toBe(404);
    expect(await eventOf(globexEvent)).toMatchObject({ likes_enabled: 1 });
    expect((await call("GET", `/e/${GLOBEX_TOKEN}`, BOB)).status).toBe(302);
  });

  it("is offered and spends their own prepaid credit on a company event, never the creator's, and copies no one's saved colour onto it", async () => {
    const addCredit = env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES (?, 1, ?, 'guests_250', 0)");
    const addBrand = env.DB.prepare("INSERT INTO host_brands (email, wrapper) VALUES (?, ?)");
    await env.DB.batch([addCredit.bind("cs_members_ann", ANN), addBrand.bind(ANN, "forest"), addBrand.bind(BOB, "plum")]);
    expect(await (await call("GET", `/host/events/${acmeEvent}/upgrade`, ANN)).text()).toContain("use-prepaid");
    expect(await (await call("GET", `/host/events/${acmeEvent}/upgrade`, BOB)).text()).not.toContain("use-prepaid");
    await addCredit.bind("cs_members_bob", BOB).run();
    expect(await (await call("GET", `/host/events/${acmeEvent}/upgrade`, BOB)).text()).toContain("use-prepaid");
    expect(await env.DB.prepare("SELECT wrapper FROM events WHERE id = ?").bind(acmeEvent).first()).toEqual({ wrapper: "cobalt" });

    expect((await call("POST", `/host/events/${acmeEvent}/use-prepaid`, BOB, { tier: "guests_250" })).status).toBe(303);

    const credits = await env.DB.prepare("SELECT buyer_email, event_id FROM pack_credits WHERE stripe_session_id LIKE 'cs_members_%' ORDER BY buyer_email").all();
    expect(credits.results).toEqual([
      { buyer_email: ANN, event_id: null },
      { buyer_email: BOB, event_id: acmeEvent },
    ]);
    expect(await env.DB.prepare("SELECT plan, wrapper FROM events WHERE id = ?").bind(acmeEvent).first()).toEqual({ plan: "guests_500", wrapper: "cobalt" });
  });

  it("pays for an upgrade on Stripe under their own email", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ id: "cs_members_checkout", url: "https://checkout.stripe.com/c/pay/cs_members" }));
    const upgrading = await makeEvent(ANN, "Acme upgrade", "e4".repeat(16), acmeId);
    expect((await call("POST", `/host/events/${upgrading}/upgrade`, BOB, { tier: "guests_25", currency: "usd" })).status).toBe(303);
    expect(new URLSearchParams(String(spy.mock.calls[0]![1]!.body)).get("customer_email")).toBe(BOB);
  });

  it("gets the zip link they asked for in their own inbox", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    expect((await call("POST", `/host/events/${acmeEvent}/download-link`, BOB)).status).toBe(303);
    expect(JSON.parse(String(spy.mock.calls[0]![1]!.body)).to).toBe(BOB);
  });
});

describe("the creator of a company event", () => {
  it("manages it while still a member", async () => {
    const page = await call("GET", `/host/events/${acmeEvent}`, ANN);
    expect(page.status).toBe(200);
    expect(await (await call("GET", "/host", ANN)).text()).toContain(ACME_NAME);
    expect((await call("GET", `/e/${ACME_TOKEN}`, ANN)).status).toBe(200);
  });

  it("loses it once removed from the company, which keeps it", async () => {
    const initech = await makeSite("Initech", "https://photos.initech-members.test", [EVE, FAY]);
    const name = "Initech retreat";
    const token = "e6".repeat(16);
    const initechEvent = await makeEvent(EVE, name, token, initech);
    await env.DB.prepare("DELETE FROM site_members WHERE site_id = ? AND email = ?").bind(initech, EVE).run();

    const page = await call("GET", `/host/events/${initechEvent}`, EVE);
    expect(page.status).toBe(404);
    expect(await page.text()).not.toContain(name);
    expect((await call("POST", `/host/events/${initechEvent}/likes`, EVE, { likes: "0" })).status).toBe(404);
    expect(await eventOf(initechEvent)).toMatchObject({ likes_enabled: 1 });
    expect(await (await call("GET", "/host", EVE)).text()).not.toContain(name);
    const guestPage = await call("GET", `/e/${token}`, EVE);
    expect(guestPage.status).toBe(302);
    expect(guestPage.headers.get("location")).toBe(`https://photos.initech-members.test/e/${token}`);
    const addAlbum = (email: string) =>
      exports.default.fetch(`https://photos.initech-members.test/e/${token}/albums`, {
        method: "POST",
        headers: { cookie: cookies[email]!, "content-type": "application/json" },
        body: JSON.stringify({ name: "Keynote" }),
      });
    expect((await addAlbum(EVE)).status).toBe(403);
    expect(await env.DB.prepare("SELECT COUNT(*) AS albums FROM albums WHERE event_id = ?").bind(initechEvent).first()).toEqual({ albums: 0 });

    expect((await call("GET", `/host/events/${initechEvent}`, FAY)).status).toBe(200);
    expect((await addAlbum(FAY)).status).toBe(201);
    expect(await (await call("GET", "/host", FAY)).text()).toContain(name);
  });
});

describe("a host in no company", () => {
  it("can't reach a company's event", async () => {
    expect((await call("GET", `/host/events/${acmeEvent}`, DAN)).status).toBe(404);
    expect((await call("POST", `/host/events/${acmeEvent}/likes`, DAN, { likes: "1" })).status).toBe(404);
  });
});

describe("the creator of a personal event who is also in a company", () => {
  it("still manages it as before", async () => {
    const page = await call("GET", `/host/events/${annPersonal}`, ANN);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(ANN_PERSONAL);
    expect((await call("POST", `/host/events/${annPersonal}/likes`, ANN, { likes: "0" })).status).toBe(303);
    expect(await eventOf(annPersonal)).toMatchObject({ host_email: ANN, site_id: null, likes_enabled: 0 });
  });
});

describe("creating an event", () => {
  const NEW_EVENT = { name: "Members test", date: "2026-07-01", mode: "everyone" };

  async function created(res: Response) {
    expect(res.status).toBe(303);
    const id = Number(/\/host\/events\/(\d+)/.exec(res.headers.get("location") ?? "")![1]);
    return eventOf(id);
  }

  it("offers a member each of their companies, the first picked, and a personal event", async () => {
    await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, ?)").bind(globexId, ANN, Date.now()).run();
    for (const path of ["/host/new", "/host"]) {
      const html = await (await call("GET", path, ANN)).text();
      expect(html, path).toContain("Whose event is it?");
      expect(html, path).toMatch(new RegExp(`<input type="radio" name="site" value="${acmeId}" checked> Acme`));
      expect(html, path).toMatch(new RegExp(`<input type="radio" name="site" value="${globexId}"> Globex`));
      expect(html, path).toMatch(/<input type="radio" name="site" value="personal"> Personal/);
    }
  });

  it("shows nothing new to a host in no company", async () => {
    for (const path of ["/host/new", "/host"]) {
      const html = await (await call("GET", path, DAN)).text();
      expect(html, path).not.toContain('name="site"');
      expect(html, path).not.toContain("Whose event is it?");
    }
  });

  it("makes a company event, or a personal one, as the member chose", async () => {
    expect(await created(await call("POST", "/host", BOB, { ...NEW_EVENT, site: String(acmeId) }))).toMatchObject({ host_email: BOB, site_id: acmeId });
    expect(await created(await call("POST", "/host", BOB, { ...NEW_EVENT, site: "personal" }))).toMatchObject({ host_email: BOB, site_id: null });
  });

  it("refuses a company the host isn't a member of, and makes no event", async () => {
    const before = await env.DB.prepare("SELECT COUNT(*) AS n FROM events").first<{ n: number }>();
    for (const [email, site] of [[BOB, String(globexId)], [DAN, String(acmeId)], [DAN, "not-a-site"]] as const) {
      const res = await call("POST", "/host", email, { ...NEW_EVENT, site });
      expect(res.status, `${email} ${site}`).toBe(400);
      expect(await res.text()).toContain("not a member of that company");
    }
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM events").first<{ n: number }>()).toEqual(before);
  });

  it("keeps the chosen company when the form comes back with an error", async () => {
    const res = await call("POST", "/host", ANN, { ...NEW_EVENT, name: "", site: String(globexId) });
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toMatch(new RegExp(`<input type="radio" name="site" value="${globexId}" checked> Globex`));
    expect(html).toMatch(new RegExp(`<input type="radio" name="site" value="${acmeId}"> Acme`));
  });

  it("makes a personal event for a host in no company, as before", async () => {
    expect(await created(await call("POST", "/host", DAN, NEW_EVENT))).toMatchObject({ host_email: DAN, site_id: null });
  });
});
