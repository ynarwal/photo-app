import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import worker from "../src/index";
import { STARTING_THEME, formOf } from "../src/features/admin/theme-form";

const ORIGIN = "https://example.com";
const OWNER = "admin-owner@example.com";
const HOST = "admin-just-a-host@example.com";
const HOUR_MS = 60 * 60 * 1000;
const WITH_ADMIN: Env = { ...env, ADMIN_EMAILS: ` Someone@example.com, ${OWNER.toUpperCase()} ` };
const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const TOKEN = "ad".repeat(16);

type Reply = { status: number; location: string | null; cache: string | null; text: string };

async function signIn(email: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`s-${email}`));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + HOUR_MS).run();
}

async function send(path: string, init: RequestInit<IncomingRequestCfProperties> = {}, email: string | null = OWNER, withEnv: Env = WITH_ADMIN): Promise<Response> {
  const ctx = createExecutionContext();
  const headers = new Headers(init.headers);
  if (email) headers.set("cookie", `session=s-${email}`);
  const response = await worker.fetch(new Request<unknown, IncomingRequestCfProperties>(`${ORIGIN}${path}`, { ...init, headers, redirect: "manual" }), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function reply(response: Response): Promise<Reply> {
  return { status: response.status, location: response.headers.get("location"), cache: response.headers.get("cache-control"), text: await response.text() };
}

const open = async (path: string) => reply(await send(path));
const post = async (path: string, fields: Record<string, string>) => reply(await send(path, { method: "POST", body: new URLSearchParams(fields) }));

function themeForm(changes: Record<string, string | File> = {}): FormData {
  const read = formOf({ ...STARTING_THEME, appName: "Acme Photos" });
  const form = new FormData();
  for (const name of ["appName", "corners", "header", "privacyUrl", ...["light", "dark"].flatMap((mode) => ["background", "text", "mutedText", "brand", "onBrand"].map((role) => `${mode}.${role}`))]) form.set(name, read(name));
  for (const [name, value] of Object.entries(changes)) form.set(name, value);
  return form;
}

const publish = async (id: number, changes: Record<string, string | File> = {}) => reply(await send(`/admin/sites/${id}/theme`, { method: "POST", body: themeForm(changes) }));

function png(...rest: number[]): File {
  return new File([new Uint8Array([...PNG_START, ...rest])], "Our Logo.PNG", { type: "image/png" });
}

async function newSite(name: string, hostname: string): Promise<number> {
  const created = await post("/admin/sites", { name, hostname });
  expect(created.status).toBe(303);
  return Number(/^\/admin\/sites\/(\d+)\?done=created$/.exec(created.location ?? "")?.[1]);
}

async function themesOf(id: number): Promise<Record<string, unknown>[]> {
  const rows = await env.DB.prepare("SELECT version, theme FROM site_themes WHERE site_id = ? ORDER BY version").bind(id).all<{ version: number; theme: string }>();
  return rows.results.map((row) => ({ version: row.version, ...JSON.parse(row.theme) }));
}

async function hostnamesOf(id: number) {
  const rows = await env.DB.prepare("SELECT hostname, is_primary FROM site_hostnames WHERE site_id = ? ORDER BY hostname").bind(id).all<{ hostname: string; is_primary: number }>();
  return Object.fromEntries(rows.results.map((row) => [row.hostname, row.is_primary]));
}

beforeAll(async () => {
  await signIn(OWNER);
  await signIn(HOST);
});

describe("who may open the admin pages", () => {
  const paths: [string, string][] = [
    ["GET", "/admin"],
    ["POST", "/admin/sites"],
    ["GET", "/admin/sites/1"],
    ["POST", "/admin/sites/1/name"],
    ["POST", "/admin/sites/1/hostnames"],
    ["POST", "/admin/sites/1/hostnames/primary"],
    ["POST", "/admin/sites/1/hostnames/remove"],
    ["POST", "/admin/sites/1/members"],
    ["POST", "/admin/sites/1/members/remove"],
    ["POST", "/admin/sites/1/theme"],
    ["POST", "/admin/sites/1/theme/restore"],
    ["GET", "/admin/sites/1/files/logo.png"],
  ];

  it("shows a signed-in host who isn't an admin the same not-found page as an unknown address", async () => {
    const unknown = await reply(await send("/nowhere", {}, HOST));
    for (const [method, path] of paths) {
      const refused = await reply(await send(path, { method }, HOST));
      expect([method, path, refused.status, refused.text]).toEqual([method, path, 404, unknown.text]);
    }
  });

  it("doesn't exist for anyone while no admin is set", async () => {
    for (const admins of [undefined, "", " , "]) {
      for (const email of [OWNER, null]) {
        const { ADMIN_EMAILS: _, ...rest } = WITH_ADMIN;
        const refused = await send("/admin", {}, email, admins === undefined ? rest : { ...rest, ADMIN_EMAILS: admins });
        expect([admins, email, refused.status]).toEqual([admins, email, 404]);
        await refused.body?.cancel();
      }
    }
  });

  it("sends a signed-out visitor to sign in and back to the page they asked for", async () => {
    const page = await reply(await send("/admin/sites/7", {}, null));
    expect([page.status, page.location]).toEqual([302, `${ORIGIN}/login?next=${encodeURIComponent("/admin/sites/7")}`]);
    const login = await reply(await send("/login?next=/admin/sites/7", {}, null));
    expect(login.text).toContain('name="next" value="/admin/sites/7"');
    const form = await reply(await send("/admin/sites", { method: "POST" }, null));
    expect([form.status, form.location]).toEqual([302, `${ORIGIN}/login`]);
  });

  it("answers 404 to HEAD, a percent-encoded path and a company that isn't there", async () => {
    for (const [path, method] of [["/admin", "HEAD"], ["/%61dmin", "GET"], ["/admin/sites/999999", "GET"]] as const) {
      const refused = await send(path, { method });
      expect([path, refused.status]).toEqual([path, 404]);
      await refused.body?.cancel();
    }
  });

  it("isn't served on a company's address", async () => {
    await newSite("Admin Fenced", "photos.fenced.test");
    const response = await worker.fetch(new Request<unknown, IncomingRequestCfProperties>("https://photos.fenced.test/admin", { headers: { cookie: `session=s-${OWNER}` } }), WITH_ADMIN, createExecutionContext());
    expect(response.status).toBe(404);
    await response.body?.cancel();
  });
});

describe("adding a company", () => {
  it("creates it with its address, lists it and opens its page", async () => {
    const id = await newSite("  Globex Admin ", "Photos.Globex.test");
    expect(await hostnamesOf(id)).toEqual({ "photos.globex.test": 1 });
    const list = await open("/admin");
    expect(list.text).toContain(`href="/admin/sites/${id}"`);
    expect(list.text).toContain("Globex Admin");
    const page = await open(`/admin/sites/${id}?done=created`);
    expect([page.status, page.cache]).toEqual([200, "no-store"]);
    expect(page.text).toContain('data-done="Company created"');
    expect(page.text).toContain('name="appName" value="Globex Admin"');
  });

  it("refuses a bad or taken name and address, keeps what was typed and adds nothing", async () => {
    await newSite("Taken Co", "photos.taken.test");
    const count = () => env.DB.prepare("SELECT COUNT(*) AS n FROM sites").first("n");
    const before = await count();
    const refusals: [string, string, string][] = [
      ["", "photos.fresh.test", "Give the company&#39;s name"],
      ["Taken Co", "photos.fresh.test", "There is already a company named Taken Co."],
      ["Fresh Co", "https://photos.fresh.test", "Give a bare hostname"],
      ["Fresh Co", "photos.taken.test", "photos.taken.test already belongs to Taken Co."],
      ["Fresh Co", "redirect.localhost", "redirect.localhost is this site’s own address."],
    ];
    for (const [name, hostname, message] of refusals) {
      const refused = await post("/admin/sites", { name, hostname });
      expect([hostname, refused.status]).toEqual([hostname, 400]);
      expect(refused.text.replaceAll("&#39;", "'")).toContain(message.replaceAll("&#39;", "'"));
      expect(refused.text).toContain(`name="hostname" value="${hostname}"`);
    }
    expect(await count()).toBe(before);
  });
});

describe("a company's name, addresses and members", () => {
  it("renames it, but not to another company's name", async () => {
    const id = await newSite("Old Name", "photos.rename.test");
    await newSite("Someone Else", "photos.else.test");
    expect((await post(`/admin/sites/${id}/name`, { name: "Someone Else" })).status).toBe(400);
    expect((await post(`/admin/sites/${id}/name`, { name: "Old Name" })).location).toBe(`/admin/sites/${id}?done=renamed`);
    await post(`/admin/sites/${id}/name`, { name: "New Name" });
    expect(await env.DB.prepare("SELECT name FROM sites WHERE id = ?").bind(id).first("name")).toBe("New Name");
  });

  it("moves guest links to another address and keeps the old one working", async () => {
    const id = await newSite("Movers", "old.movers.test");
    await post(`/admin/sites/${id}/hostnames`, { hostname: "new.movers.test" });
    expect(await hostnamesOf(id)).toEqual({ "new.movers.test": 0, "old.movers.test": 1 });
    await post(`/admin/sites/${id}/hostnames/primary`, { hostname: "new.movers.test" });
    expect(await hostnamesOf(id)).toEqual({ "new.movers.test": 1, "old.movers.test": 0 });
  });

  it("keeps the main address when asked to use one that belongs to someone else, or to remove it", async () => {
    const id = await newSite("Keepers", "photos.keepers.test");
    const other = await newSite("Others", "photos.others.test");
    await post(`/admin/sites/${id}/hostnames/primary`, { hostname: "photos.others.test" });
    await post(`/admin/sites/${id}/hostnames/remove`, { hostname: "photos.keepers.test" });
    await post(`/admin/sites/${id}/hostnames/remove`, { hostname: "photos.others.test" });
    expect(await hostnamesOf(id)).toEqual({ "photos.keepers.test": 1 });
    expect(await hostnamesOf(other)).toEqual({ "photos.others.test": 1 });
  });

  it("removes a spare address and refuses one that is taken", async () => {
    const id = await newSite("Spare", "photos.spare.test");
    await post(`/admin/sites/${id}/hostnames`, { hostname: "two.spare.test" });
    const taken = await post(`/admin/sites/${id}/hostnames`, { hostname: "two.spare.test" });
    expect(taken.status).toBe(400);
    expect(taken.text).toContain("two.spare.test already belongs to Spare.");
    await post(`/admin/sites/${id}/hostnames/remove`, { hostname: "two.spare.test" });
    expect(await hostnamesOf(id)).toEqual({ "photos.spare.test": 1 });
  });

  it("gives a member the company's events and takes them away again", async () => {
    const id = await newSite("Clubhouse", "photos.club.test");
    const seesCompany = async () => (await reply(await send("/host/new", {}, HOST))).text.includes("Clubhouse");
    expect((await post(`/admin/sites/${id}/members`, { email: "not an email" })).status).toBe(400);
    await post(`/admin/sites/${id}/members`, { email: ` ${HOST.toUpperCase()} ` });
    await post(`/admin/sites/${id}/members`, { email: HOST });
    expect(await seesCompany()).toBe(true);
    expect((await open(`/admin/sites/${id}`)).text).toContain(HOST);
    await post(`/admin/sites/${id}/members/remove`, { email: HOST });
    expect(await seesCompany()).toBe(false);
  });
});

describe("a company's look", () => {
  it("is live for guests as soon as it is published, with its logo", async () => {
    const id = await newSite("Looker", "photos.looker.test");
    const published = await publish(id, { "light.brand": "#0B3D91", "light.onBrand": "#ffffff", logo: png(1, 2, 3) });
    expect(published.location).toBe(`/admin/sites/${id}?done=theme`);

    const [theme] = await themesOf(id);
    expect(theme).toMatchObject({ version: 1, appName: "Acme Photos", logo: expect.stringMatching(/^logo-[0-9a-f]{8}\.png$/) });
    const guestPage = await exports.default.fetch("https://photos.looker.test/privacy");
    const html = await guestPage.text();
    expect(html).toContain("Acme Photos");
    expect(html).toContain("--accent: #0b3d91");

    const logo = await send(`/admin/sites/${id}/files/${String(theme?.logo)}`);
    expect([logo.status, logo.headers.get("content-type"), logo.headers.get("x-content-type-options")]).toEqual([200, "image/png", "nosniff"]);
    expect([...new Uint8Array(await logo.arrayBuffer())]).toEqual([...PNG_START, 1, 2, 3]);
    const missing = await send(`/admin/sites/${id}/files/logo-00000000.png`);
    expect(missing.status).toBe(404);
    await missing.body?.cancel();
  });

  it("keeps the logo when no new one is chosen, until its Remove box is ticked", async () => {
    const id = await newSite("Logo Keeper", "photos.logokeeper.test");
    await publish(id, { logo: png(4) });
    await publish(id, { corners: "round", logo: new File([], "") });
    await publish(id, { "logo-remove": "on" });
    const [first, second, third] = await themesOf(id);
    expect(second).toEqual({ ...first, version: 2, corners: "round" });
    expect(third?.logo).toBeNull();
  });

  it("refuses unreadable colours and wrong files, says why, keeps the form and saves nothing", async () => {
    const id = await newSite("Unreadable", "photos.unreadable.test");
    const pale = await publish(id, { "light.text": "#eeeeee", appName: "Typed Name" });
    expect(pale.status).toBe(400);
    expect(pale.text).toContain("colours.light: text #eeeeee on background #f8f8f8 has a contrast of");
    expect(pale.text).toContain('name="light.text" value="#eeeeee"');
    expect(pale.text).toContain('name="appName" value="Typed Name"');
    const wrongIcon = await publish(id, { icon: png(1) });
    expect(wrongIcon.status).toBe(400);
    expect(wrongIcon.text).toContain("icon: Our Logo.PNG is not a PNG image.");
    expect(await themesOf(id)).toEqual([]);
    const stored = await env.PHOTOS.list({ prefix: `sites/${id}/` });
    expect(stored.objects).toEqual([]);
  });

  it("doesn't store a header photo that the chosen header doesn't show", async () => {
    const id = await newSite("No Photo", "photos.nophoto.test");
    const size = [0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 2, 0, 0, 0, 2, 0];
    await publish(id, { header: "filled", headerImage: png(...size) });
    expect((await themesOf(id))[0]?.headerImage).toBeNull();
    expect((await env.PHOTOS.list({ prefix: `sites/${id}/` })).objects).toEqual([]);
  });

  it("restores an old look as a new version, so nothing is lost", async () => {
    const id = await newSite("Restorer", "photos.restorer.test");
    await publish(id, { appName: "First" });
    await publish(id, { appName: "Second" });
    const restored = await post(`/admin/sites/${id}/theme/restore`, { version: "1" });
    expect(restored.location).toBe(`/admin/sites/${id}?done=restored`);
    expect((await themesOf(id)).map((theme) => [theme.version, theme.appName])).toEqual([[1, "First"], [2, "Second"], [3, "First"]]);
    const page = (await open(`/admin/sites/${id}`)).text;
    expect(page.match(/class="tag">Live/g)).toHaveLength(1);
    expect(page.match(/aria-label="Restore version \d"/g)).toEqual(['aria-label="Restore version 2"', 'aria-label="Restore version 1"']);
    expect(page).toContain(`<i style="background: ${STARTING_THEME.colours.light.brand}">`);
    expect((await post(`/admin/sites/${id}/theme/restore`, { version: "9" })).status).toBe(404);
  });

  it("still opens when the saved look no longer passes the checks, says so, and won't restore it", async () => {
    const id = await newSite("Broken", "photos.broken.test");
    await env.DB.prepare("INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (?, 1, '{}', 0)").bind(id).run();
    const page = await open(`/admin/sites/${id}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain("The saved look no longer passes the checks");
    const refused = await post(`/admin/sites/${id}/theme/restore`, { version: "1" });
    expect(refused.status).toBe(400);
    expect(refused.text).toContain("That look no longer passes the checks.");
    expect(await themesOf(id)).toHaveLength(1);
  });
});

describe("a company's events", () => {
  it("are listed with their plan and photos, and never their guest link", async () => {
    const id = await newSite("Eventful", "photos.eventful.test");
    const insert = env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, site_id, plan) VALUES (?, ?, '2026-06-01', ?, 0, ?, ?, ?)");
    await env.DB.batch([
      insert.bind(HOST, "Launch party", TOKEN, Date.now() + HOUR_MS, id, "guests_50"),
      insert.bind(HOST, "Old offsite", "ae".repeat(16), 1, id, "free"),
      insert.bind(HOST, "Early picnic", "af".repeat(16), Date.now() + HOUR_MS, id, "before_pricing"),
    ]);
    const { text } = await open(`/admin/sites/${id}`);
    expect(text).toContain("Launch party");
    expect(text).toContain("Up to 50 guests · 0 photos");
    expect(text).toContain("Before pricing · 0 photos");
    expect(text.match(/class="tag">Expired/g)).toHaveLength(1);
    expect(text).toContain("3 events, 2 paid");
    expect(text).not.toContain(TOKEN);
  });

  it("name the biggest size the same for events that bought a size no longer sold", async () => {
    const id = await newSite("Big events", "photos.big-events.test");
    const insert = env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, site_id, plan) VALUES (?, 'Gala', '2026-06-01', ?, 0, ?, ?)");
    await env.DB.batch(["guests_100", "guests_250", "guests_500"].map((plan) => insert.bind(HOST, crypto.randomUUID().replaceAll("-", ""), id, plan)));
    const { text } = await open(`/admin/sites/${id}`);
    expect(text.match(/Over 50 guests · 0 photos/g)).toHaveLength(3);
  });
});
