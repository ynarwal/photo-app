import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { toHex } from "../src/core/event";

// A lookup through byId or find(document, ...) throws when its element is missing, which stops the page's script.
// So every element a script asks for that way must be on every page that loads the script, with the right tag.
const SOURCES = Object.fromEntries(
  Object.entries(import.meta.glob<string>(["../src/client/**/*.ts", "../src/features/*/client/**/*.ts"], { query: "?raw", import: "default", eager: true })).map(([path, source]) => [path.replace("../", ""), source]),
);

const HOST_EMAIL = "elements@example.com";
const SESSION = "elements-session";
const GUEST = "guest_name=Vee";
const HOST = `session=${SESSION}`;

// One event per setting that adds or removes parts of a page.
const EVENTS: Record<string, string> = {
  "with default settings": "name = name",
  "on the free plan": "plan = 'free'",
  "on a paid plan": "plan = 'guests_25'",
  "only the host adds photos to": "just_me = 1",
  "with approval": "approval_required = 1",
  "with photos of me": "faces_enabled = 1",
  "revealed later": `reveal_mode = 'at', reveal_at = ${Date.now() + 3600_000}`,
  "never revealed": "reveal_mode = 'never'",
  "with a password": "password_hash = 'h', password_salt = 's'",
  "for invited guests": "invite_only = 1",
  "about to expire": `expires_at = ${Date.now() + 3 * 24 * 3600_000}`,
  "with no photos": "name = name",
};
const SITE_PAGES = ["/", "/demo", "/demo?kind=trip", "/login", "/host", "/host/new", "/offline", "/privacy", "/feedback", "/gift", "/organisers"];

const TAGS: Record<string, string> = {
  HTMLAnchorElement: "a", HTMLAudioElement: "audio", HTMLButtonElement: "button", HTMLCanvasElement: "canvas", HTMLDialogElement: "dialog", HTMLDivElement: "div",
  HTMLFieldSetElement: "fieldset", HTMLFormElement: "form", HTMLImageElement: "img", HTMLInputElement: "input", HTMLLabelElement: "label", HTMLLIElement: "li",
  HTMLOListElement: "ol", HTMLOutputElement: "output", HTMLParagraphElement: "p", HTMLSelectElement: "select", HTMLSpanElement: "span", HTMLTemplateElement: "template",
  HTMLTextAreaElement: "textarea", HTMLUListElement: "ul", SVGElement: "svg",
};
const IMPORT = /(?:from|import)\s*"(\.[^"]+)"/g;
const BY_ID = /\bbyId\(\s*"([\w-]+)"(?:,\s*(\w+))?/g;
const FIND = /\bfind\(\s*document,\s*(?:"([^"]+)"|'([^']+)')(?:,\s*(\w+))?/g;

type Wanted = { selector: string; type: string | undefined; file: string };

function filesOf(entry: string): string[] {
  const files = [entry];
  for (const file of files) {
    for (const [, specifier] of SOURCES[file]!.matchAll(IMPORT)) {
      const path = `${new URL(specifier!, `file:///${file}`).pathname.slice(1)}.ts`;
      if (path in SOURCES && !files.includes(path)) files.push(path);
    }
  }
  return files;
}

function wantedBy(script: string): Wanted[] {
  const entry = Object.keys(SOURCES).find((path) => new RegExp(`/client/${script}\\.ts$`).test(path));
  if (!entry) throw new Error(`No source for the page script ${script}`);
  return filesOf(entry).flatMap((file) => [
    ...[...SOURCES[file]!.matchAll(BY_ID)].map((m) => ({ selector: `#${m[1]}`, type: m[2], file })),
    ...[...SOURCES[file]!.matchAll(FIND)].map((m) => ({ selector: m[1] ?? m[2]!, type: m[3], file })),
  ]);
}

async function scriptsOn(html: string): Promise<string[]> {
  const scripts: string[] = [];
  await new HTMLRewriter()
    .on("script[src]", { element: (element) => void scripts.push(/^\/assets\/([a-z-]+)\.[0-9a-f]+\.js$/.exec(element.getAttribute("src") ?? "")?.[1] ?? "") })
    .transform(new Response(html))
    .text();
  return scripts.filter((script) => script !== "");
}

async function firstTags(html: string, selectors: string[]): Promise<Map<string, string>> {
  const tags = new Map<string, string>();
  const rewriter = new HTMLRewriter();
  for (const selector of new Set(selectors)) {
    rewriter.on(selector, { element: (element) => void (tags.has(selector) || tags.set(selector, element.tagName)) });
  }
  await rewriter.transform(new Response(html)).text();
  return tags;
}

async function missingOn(page: string, html: string, scripts: string[]): Promise<string[]> {
  const wanted = scripts.flatMap((script) => wantedBy(script).map((want) => ({ ...want, script })));
  const tags = await firstTags(html, wanted.map((want) => want.selector));
  return wanted.flatMap(({ selector, type, file, script }) => {
    const tag = tags.get(selector);
    if (tag === undefined) return [`${file}: ${selector} is missing (script ${script}) | ${page}`];
    const expected = type === undefined || type === "HTMLElement" ? tag : TAGS[type];
    return expected === tag ? [] : [`${file}: ${selector} is a ${tag}, not a ${type} | ${page}`];
  });
}

const EDIT_EVENT = "edit-event";

const pages: { page: string; path: string; cookie: string }[] = SITE_PAGES.flatMap((path) => [
  { page: `${path} signed out`, path, cookie: "" },
  { page: `${path} signed in`, path, cookie: HOST },
]);

beforeAll(async () => {
  const hash = toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SESSION))));
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST_EMAIL, Date.now() + 3600_000).run();
  for (const [index, [name, settings]] of Object.entries(EVENTS).entries()) {
    const token = (index + 1).toString(16).repeat(32);
    const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Elements', '2026-06-01', ?, ?) RETURNING id")
      .bind(HOST_EMAIL, token, Date.now())
      .first<{ id: number }>();
    await env.DB.prepare(`UPDATE events SET ${settings} WHERE id = ?`).bind(event!.id).run();
    if (name !== "with no photos") {
      await env.DB.batch(
        [0, 1].map((pending) =>
          env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, 'Ann', 'image/jpeg', 1000, ?)").bind(crypto.randomUUID(), event!.id, 1 - pending),
        ),
      );
    }
    for (const path of ["", "?preview=1", "/slideshow", "/guestbook"]) {
      for (const [viewer, cookie] of Object.entries({ guest: GUEST, "new guest": "", host: HOST })) pages.push({ page: `${path || "event page"} as ${viewer}, event ${name}`, path: `/e/${token}${path}`, cookie });
    }
    for (const path of ["", "?upgraded=1", "/cards", "/upgrade", "/guest-page", "/settings", "/stats"]) pages.push({ page: `host${path}, event ${name}`, path: `/host/events/${event!.id}${path}`, cookie: HOST });
  }
});

// Edit event's script adds these to the page before it looks anything up in them. No other script may count on them.
async function editPartsFor(path: string): Promise<string> {
  const token = /^\/e\/(\w+)$/.exec(path)?.[1];
  const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>();
  return (await exports.default.fetch(`https://example.com/host/events/${event!.id}/edit`, { headers: { cookie: HOST } })).text();
}

it("reports an element that only Edit event's parts hold when the page is checked without them", async () => {
  const host = pages.find(({ path, cookie }) => /^\/e\/\w+$/.test(path) && cookie === HOST)!;
  const html = await (await exports.default.fetch(`https://example.com${host.path}`, { headers: { cookie: HOST } })).text();
  const missing = await missingOn(host.page, html, [EDIT_EVENT]);
  expect(missing.join("\n")).toContain("#edit-done is missing");
  expect(await missingOn(host.page, html + (await editPartsFor(host.path)), [EDIT_EVENT])).toEqual([]);
});

const OPENS_EVERY_PAGE_MS = 30_000;

it("every element a page's scripts require is on that page, with the right tag", async () => {
  const problems: string[] = [];
  const scripts = new Set<string>();
  for (const { page, path, cookie } of pages) {
    const response = await exports.default.fetch(`https://example.com${path}`, { headers: { cookie }, redirect: "manual" });
    const html = await response.text();
    const own = await scriptsOn(html);
    for (const script of own) scripts.add(script);
    problems.push(...(await missingOn(page, html, own.filter((script) => script !== EDIT_EVENT))));
    if (!own.includes(EDIT_EVENT)) continue;
    const parts = await editPartsFor(path);
    problems.push(...(await missingOn(`${page}, editing`, html + parts, [EDIT_EVENT, ...(await scriptsOn(parts))])));
  }
  expect([...scripts].sort()).toEqual(expect.arrayContaining(["edit-event", "faces", "guest", "guestbook", "host", "host-home", "new-event", "print", "reveal", "slideshow", "upload", "viewer"]));
  expect(problems).toEqual([]);
}, OPENS_EVERY_PAGE_MS);
