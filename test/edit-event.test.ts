import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { toHex } from "../src/core/event";

const ORIGIN = "https://example.com";
const HOST = "edit-host@example.com";
const HOST_COOKIE = "session=edit-session";
const GUEST_COOKIE = "guest_name=Ann";
const SAVED_NOTE = 'Hello & "welcome"';

type Made = { id: number; token: string };

async function makeEvent(settings = "name = name", { photos = 1 } = {}): Promise<Made> {
  const token = crypto.randomUUID().replace(/-/g, "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, 'Edit party', '2030-06-01', ?, ?, 'guests_25') RETURNING id")
    .bind(HOST, token, Date.now())
    .first<{ id: number }>();
  if (!row) throw new Error("The test event wasn't saved");
  await env.DB.prepare(`UPDATE events SET ${settings} WHERE id = ?`).bind(row.id).run();
  for (let i = 0; i < photos; i++) {
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', 1)").bind(crypto.randomUUID(), row.id).run();
  }
  return { id: row.id, token };
}

const get = (path: string, cookie = HOST_COOKIE, headers: Record<string, string> = {}) =>
  exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie, ...headers }, redirect: "manual" });
const text = async (path: string, cookie?: string) => (await get(path, cookie)).text();
const editParts = (event: Made) => text(`/host/events/${event.id}/edit`);

function post(path: string, fields: Record<string, string>, cookie = HOST_COOKIE) {
  return exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", body: new URLSearchParams(fields), headers: { cookie, origin: ORIGIN }, redirect: "manual" });
}

const all = (html: string, pattern: RegExp) => [...html.matchAll(pattern)].map((match) => match[1] ?? "");
const idsIn = (html: string) => all(html, /\sid="([^"]+)"/g);
const openedIn = (html: string) => new Set(all(html, /<button[^>]*\sdata-sheet="([^"]+)"/g));
const sheetIn = (html: string, id: string) => new RegExp(`<dialog id="${id}"[\\s\\S]*?</dialog>`).exec(html)?.[0];

// What a form can change: each address it saves to, with the fields it sends there.
function savesIn(html: string): string[] {
  return [...html.matchAll(/<form[^>]*method="post"[^>]*>[\s\S]*?<\/form>/g)].flatMap(([form]) => {
    const [open = ""] = /^<form[^>]*>/.exec(form) ?? [];
    const addresses = [...all(open, /\saction="([^"]+)"/g), ...all(form, /\sformaction="([^"]+)"/g)];
    const fields = all(form, /\sname="([^"]+)"/g);
    return addresses.flatMap((address) => [address, ...fields.map((field) => `${address} ${field}`)]);
  });
}

// Their features add these whether or not this event has a setting that opens them.
const SENT_WITH_EVERY_EVENT = ["upgrade-sheet", "notifications-sheet"];

const EVERY_KIND: Record<string, string> = {
  "on a paid plan": "plan = 'guests_25'",
  "on the free plan": "plan = 'free'",
  "that only the host adds photos to": "just_me = 1",
  "for invited guests": "invite_only = 1",
  "with a password": "password_hash = 'h', password_salt = 's'",
  "with approval": "approval_required = 1",
  "revealed later": "reveal_mode = 'at', reveal_at = 4102444800000",
  "with a note": "welcome_note = 'Hi'",
  "extended already": `extended = 1, expires_at = ${Date.now() + 9e9}`,
  "about to expire": `expires_at = ${Date.now() + 2 * 86_400_000}`,
};

beforeAll(async () => {
  const hash = toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("edit-session"))));
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST, Date.now() + 3600_000).run();
});

describe("what Edit event can change", () => {
  for (const [kind, settings] of Object.entries(EVERY_KIND)) {
    it(`reaches every setting on the Look and Settings pages of an event ${kind}`, async () => {
      const event = await makeEvent(settings);
      const edit = await editParts(event);
      const opened = openedIn(edit);
      const reachable = new Set([...savesIn(edit.replace(/<dialog[\s\S]*?<\/dialog>/g, "")), ...[...opened].flatMap((id) => savesIn(sheetIn(edit, id) ?? ""))]);
      let checked = 0;
      for (const page of ["guest-page", "settings"]) {
        const html = await text(`/host/events/${event.id}/${page}`);
        for (const id of all(html, /class="secondary setting-row[^"]*" data-sheet="([^"]+)"/g)) {
          const sheet = sheetIn(html, id);
          expect(sheet, `${page} opens #${id}`).toBeDefined();
          const missing = savesIn(sheet ?? "").filter((save) => !reachable.has(save));
          expect(missing, `#${id} on ${page}`).toEqual([]);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(5);
    });
  }

  it("opens only sheets that came with it, and brings no sheet nothing opens", async () => {
    for (const settings of Object.values(EVERY_KIND)) {
      const edit = await editParts(await makeEvent(settings));
      const sheets = all(edit, /<dialog id="([^"]+)"/g);
      expect([...openedIn(edit)].filter((id) => !sheets.includes(id))).toEqual([]);
      expect(sheets.filter((id) => !openedIn(edit).has(id) && !SENT_WITH_EVERY_EVENT.includes(id)), settings).toEqual([]);
    }
  });

  it("uses the Settings page's own words for what it lists", async () => {
    const event = await makeEvent();
    const more = sheetIn(await editParts(event), "edit-more-sheet") ?? "";
    const pages = (await text(`/host/events/${event.id}/guest-page`)) + (await text(`/host/events/${event.id}/settings`));
    const wordsIn = (html: string) => all(html, /<span class="(?:title|hint)"[^>]*>([^<]+)<\/span>/g).map((words) => words.trim());
    const ownWords = wordsIn(more).filter((words) => !pages.includes(words));
    expect(wordsIn(more)).toEqual(expect.arrayContaining(["Who can join", "Just me", "When guests see photos", "Extend by 30 days", "Revoke link", "Delete event"]));
    expect(ownWords).toEqual(["Let guests like photos.", "Let guests comment on photos.", "Share, print and stats", "Your link and QR code, print kit, photo download, stats and plan."]);
  });

  it("shows each switch as it is saved, named by its title and described by its hint", async () => {
    const edit = await editParts(await makeEvent("approval_required = 1, likes_enabled = 0, comments_enabled = 1, just_me = 0, faces_enabled = 1"));
    const more = sheetIn(edit, "edit-more-sheet") ?? "";
    const isOn = Object.fromEntries([...more.matchAll(/<form method="post" action="[^"]*\/([a-z-]+)"[^>]*>[\s\S]*?(<input[^>]*>)/g)].map(([, path, input = ""]) => [path, / checked/.test(input)]));
    expect(isOn).toMatchObject({ approval: true, likes: false, comments: true, "just-me": false });
    expect(Object.entries(isOn).filter(([, on]) => on).length).toBe(3);
    const ids = idsIn(more);
    const named = all(more, /aria-(?:labelledby|describedby)="([^"]+)"/g);
    expect(named.length).toBeGreaterThan(10);
    for (const id of named) expect(ids).toContain(id);
  });

  it("offers the paid settings of a free event as the way to upgrade", async () => {
    const edit = await editParts(await makeEvent("plan = 'free'"));
    const buttons = edit.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? [];
    const paid = buttons.filter((button) => button.includes("plan-stamp"));
    expect(paid).toHaveLength(2);
    expect(paid.filter((button) => button.includes("Approval, password, invite-only and reveal"))).toHaveLength(1);
    expect(paid.filter((button) => button.includes("Keep photos longer"))).toHaveLength(1);
    expect(new Set(paid.flatMap((button) => [...openedIn(button)]))).toEqual(new Set(["upgrade-sheet"]));
    expect(savesIn(edit).filter((save) => /\/(approval|password|invite-only|reveal)\b/.test(save))).toEqual([]);
  });

  it("has nothing under the header but the cover button, and hides that row when there is no cover to add", async () => {
    const underHeader = (html: string) => /<div class="edit-only" id="edit-look" data-place="under-header">([\s\S]*?)<\/div>/.exec(html)?.[1];
    for (const plan of ["free", "guests_25"]) {
      const event = await makeEvent(`plan = '${plan}'`);
      const row = underHeader(await editParts(event)) ?? "";
      expect(row.match(/<button/g), plan).toHaveLength(1);
      expect(row, plan).toContain("Add a cover");
      expect(underHeader(await editParts(await makeEvent(`plan = '${plan}'`, { photos: 0 }))), plan).toBe("");
    }
  });

  it("offers a cover only when there is a photo to pick", async () => {
    const offers = (html: string) => ({ add: html.includes("Add a cover"), edit: html.includes('aria-label="Edit the cover photo"') });
    const event = await makeEvent();
    expect(offers(await editParts(event))).toEqual({ add: true, edit: false });
    expect(await editParts(await makeEvent("name = name", { photos: 0 }))).not.toMatch(/id="cover-sheet"|data-sheet="cover-sheet"/);
    await env.DB.prepare("UPDATE events SET cover_photo_id = (SELECT id FROM photos WHERE event_id = ?1) WHERE id = ?1").bind(event.id).run();
    expect(offers(await editParts(event))).toEqual({ add: false, edit: true });
  });

  it("puts a pencil on the note and challenges that are there, and a button where they are missing", async () => {
    const empty = await editParts(await makeEvent());
    expect(empty).toContain("Add a welcome note");
    expect(empty).toContain("Add photo challenges");
    const event = await makeEvent("welcome_note = 'Hi'");
    await env.DB.prepare("INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (?, 'The cake', 1, 1)").bind(event.id).run();
    const full = await editParts(event);
    expect(full).not.toContain("Add a welcome note");
    expect(full).not.toContain("Add photo challenges");
    const covered = all(full, /\sdata-covers="#([^"]+)"/g);
    expect(covered.sort()).toEqual(["challenges", "top", "welcome"]);
    expect(idsIn(await text(`/e/${event.token}`))).toEqual(expect.arrayContaining(covered));
  });

  it("keeps the cover when only the note is saved, and neither form sends the other's old value", async () => {
    const event = await makeEvent("welcome_note = 'Old note'");
    const photo = await env.DB.prepare("SELECT id FROM photos WHERE event_id = ?").bind(event.id).first<string>("id");
    await env.DB.prepare("UPDATE events SET cover_photo_id = ? WHERE id = ?").bind(photo, event.id).run();
    const forms = [...(await editParts(event)).matchAll(/<form[^>]*action="[^"]*\/welcome"[\s\S]*?<\/form>/g)].map(([form]) => all(form, /\sname="([^"]+)"/g));
    expect(forms).toEqual([["note", "signature"], ["cover"]]);
    expect((await post(`/host/events/${event.id}/welcome?from=edit`, { note: "New note", signature: "" })).status).toBe(303);
    const saved = await env.DB.prepare("SELECT welcome_note, cover_photo_id FROM events WHERE id = ?").bind(event.id).first();
    expect(saved).toEqual({ welcome_note: "New note", cover_photo_id: photo });
  });

  it("keeps the saved note and its signature when only the cover is saved", async () => {
    const event = await makeEvent();
    await post(`/host/events/${event.id}/welcome`, { note: SAVED_NOTE, signature: "Maya", cover: "" });
    const form = /<form[^>]*class="cover-form"[\s\S]*?<\/form>/.exec(await editParts(event))?.[0] ?? "";
    const plain = (value: string) => value.replaceAll("&#34;", '"').replaceAll("&#38;", "&");
    const fields = Object.fromEntries([...form.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map(([, name = "", value = ""]) => [name, plain(value)]));
    const photo = await env.DB.prepare("SELECT id FROM photos WHERE event_id = ?").bind(event.id).first<string>("id");
    expect((await post(`/host/events/${event.id}/welcome?from=edit`, { ...fields, cover: photo ?? "" })).status).toBe(303);
    const saved = await env.DB.prepare("SELECT welcome_note, welcome_signature, cover_photo_id FROM events WHERE id = ?").bind(event.id).first();
    expect(saved).toEqual({ welcome_note: SAVED_NOTE, welcome_signature: "Maya", cover_photo_id: photo });
  });
});

it("lets anyone in the company edit its event, and says it uses the company's theme", async () => {
  const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Edit Co', 1) RETURNING id").first<number>("id");
  const event = await makeEvent();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 1)").bind(site, HOST),
    env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES ('photos.edit-co.test', ?, 1)").bind(site),
    env.DB.prepare("UPDATE events SET host_email = 'colleague@example.com', site_id = ? WHERE id = ?").bind(site, event.id),
  ]);
  expect(await text(`/e/${event.token}`)).toContain('id="edit-open"');
  const edit = await editParts(event);
  expect(edit).toContain("This event uses your company's theme.");
  expect([...openedIn(edit)]).toContain("details-sheet");
});

describe("where Edit event lives", () => {
  it("sends a save made there back to its parts", async () => {
    const event = await makeEvent();
    const saved = await post(`/host/events/${event.id}/details?from=edit`, { name: "New name", date: "2030-06-02", event_date: "2030-06-02" });
    expect(saved.status).toBe(303);
    expect(saved.headers.get("location")).toBe(`/host/events/${event.id}/edit`);
    expect(await editParts(event)).toContain('value="New name"');
  });

  it("goes to the event when a host opens the address of its parts", async () => {
    const event = await makeEvent();
    const opened = await get(`/host/events/${event.id}/edit`, HOST_COOKIE, { "sec-fetch-dest": "document" });
    expect(opened.status).toBe(303);
    expect(opened.headers.get("location")).toBe(`/e/${event.token}`);
  });

  it("adds no id the event page already has", async () => {
    for (const settings of Object.values(EVERY_KIND)) {
      const event = await makeEvent(settings);
      const page = idsIn(await text(`/e/${event.token}`));
      const edit = idsIn(await editParts(event));
      expect(edit.filter((id) => page.includes(id)), settings).toEqual([]);
      expect(edit.filter((id, index) => edit.indexOf(id) !== index), settings).toEqual([]);
    }
  });
});

describe("a guest's page", () => {
  async function scriptsAndStyles(html: string): Promise<string> {
    const files = new Set(all(html, /(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g));
    expect(files.size).toBeGreaterThan(1);
    return (await Promise.all([...files].map((file) => text(file, GUEST_COOKIE)))).join("\n");
  }

  it("holds nothing from Edit event, in its page, scripts or styles, and neither does the host's guest preview", async () => {
    const event = await makeEvent("welcome_note = 'Hi'");
    const guest = await text(`/e/${event.token}`, GUEST_COOKIE);
    expect(guest).not.toContain(`/host/events/${event.id}`);
    for (const page of [guest, await text(`/e/${event.token}?preview=1`)]) {
      for (const trace of ["Edit event", "edit-open", "edit-event", "Tap anything outlined", "More settings", "Your events"]) expect(page).not.toContain(trace);
    }
    const files = await scriptsAndStyles(guest);
    for (const trace of ["edit-event", "edit-part", "edit-open", ".editing"]) expect(files).not.toContain(trace);
  });

  it("is told apart from the host's, whose page has the button and its script", async () => {
    const event = await makeEvent();
    const host = await text(`/e/${event.token}`);
    expect(host).toContain('id="edit-open"');
    expect(host).toMatch(/src="\/assets\/edit-event\.[0-9a-f]+\.js"/);
    const files = await scriptsAndStyles(host);
    for (const trace of ["edit-event", "edit-part", "edit-open"]) expect(files).toContain(trace);
    expect(await editParts(event)).toContain(".editing");
  });
});

describe("the styles for Edit event", () => {
  const stylesOf = async (event: Made) => /<style>([\s\S]*?)<\/style>/.exec(await editParts(event))?.[1] ?? "";

  it("touch nothing on the event page until Edit event is on", async () => {
    const event = await makeEvent("welcome_note = 'Hi'");
    await env.DB.prepare("INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (?, 'The cake', 1, 1)").bind(event.id).run();
    const page = (await text(`/e/${event.token}`)).replace(/<style>[\s\S]*?<\/style>/g, "");
    const onPage = new Set([...idsIn(page).map((id) => `#${id}`), ...all(page, /\sclass="([^"]+)"/g).flatMap((names) => names.split(" ").map((name) => `.${name}`))]);
    expect(onPage).toContain("#welcome");
    const selectors = [...(await stylesOf(event)).matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap(([, list = ""]) => list.trim().split(/,(?![^(]*\))/)).map((selector) => selector.trim());
    expect(selectors.length).toBeGreaterThan(50);
    const waitsForEditEvent = (selector: string) => selector.startsWith(":where(body.host, #edit-event)") || selector.includes(".editing");
    const needed = (selector: string) => selector.replace(/\([^)]*\)/g, "").match(/[#.][a-z][\w-]*/g) ?? [];
    const couldMatch = selectors.filter((selector) => !waitsForEditEvent(selector) && needed(selector).every((name) => onPage.has(name)));
    expect(couldMatch).toEqual([":is(button.edit-part, button.edit-gap, #edit-look button):active", ":is(button.edit-part, button.edit-gap, #edit-look button, #edit-bar button, #edit-done):focus-visible"]);
  });
});
