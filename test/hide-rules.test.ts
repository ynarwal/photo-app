// Four views hide the event page's main column by listing ids in one rule each. Nothing else ties those lists to
// the markup, so this renders the guest and host pages and checks each rule against what is really there.
import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { textWithCss } from "./stylesheet";

type Tag = { tag: string; id: string; classes: string[]; ancestors: Tag[] };
type View = { name: string; rule: string; allowed: Record<string, string> };

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

// Reasons an element in the main column may stay on screen while a view is open.
const ALWAYS_ALLOWED: Record<string, string> = {
  tabs: "the tabs are how a guest moves between views",
  albums: "the albums shelf shows only while its own view is open",
  found: "Photos I'm in shows only while its own view is open",
  guestbook: "the guestbook shows only while its own view is open",
  "grid-end": "an empty marker that loads more of the grid",
  "create-event": "the invitation to make your own event closes the page under every view",
};

const VIEWS: View[] = [
  { name: "albums", rule: "body.albums-open", allowed: {} },
  { name: "found", rule: "body.found-open", allowed: {} },
  { name: "guestbook", rule: "body.guestbook-open", allowed: {} },
  {
    name: "editing",
    rule: "body.event.editing",
    allowed: {
      toolbar: "the host edits with the tabs and toolbar still there; the edit styles only stop it sticking",
      "highlights-note": "explains the Highlights tab, which still works while the host edits",
      roll: "the host edits the welcome note in place, above the photos",
    },
  },
];

async function tagsOf(html: string): Promise<Tag[]> {
  const tags: Tag[] = [];
  const stack: Tag[] = [];
  await new HTMLRewriter()
    .on("*", {
      element(element) {
        const tag: Tag = { tag: element.tagName, id: element.getAttribute("id") ?? "", classes: (element.getAttribute("class") ?? "").split(/\s+/).filter(Boolean), ancestors: [...stack] };
        tags.push(tag);
        if (VOID.has(element.tagName)) return;
        try {
          element.onEndTag(() => void stack.pop());
          stack.push(tag);
        } catch {
          // Elements the parser closes on its own, like an SVG <path/>, hold nothing.
        }
      },
    })
    .transform(new Response(html))
    .text();
  return tags;
}

// The selectors a view's rule hides, as written in `<rule> :is(a, b, c) { display: none; }`.
function hiddenBy(rule: string, css: string): string[] | null {
  const escaped = rule.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`${escaped} :is\\(([^)]*)\\)\\s*\\{\\s*display:\\s*none;?\\s*\\}`).exec(css);
  if (!match) return null;
  return match[1]!.split(",").map((selector) => selector.trim());
}

function isShut(tag: Tag): boolean {
  return [tag, ...tag.ancestors].some((t) => t.tag === "dialog" || t.tag === "template");
}

function isNamed(tag: Tag, selectors: string[]): boolean {
  return selectors.includes(`#${tag.id}`) || tag.classes.some((name) => selectors.includes(`.${name}`));
}

// Problems with one view's rule on one page: ids it names that aren't there, and elements in the main column it leaves showing.
function hideRuleProblems(tags: Tag[], selectors: string[], allowed: Record<string, string>): string[] {
  const open = tags.filter((tag) => !isShut(tag));
  const ids = new Set(open.map((tag) => tag.id));
  const classes = new Set(open.flatMap((tag) => tag.classes));

  const missing = selectors.flatMap((selector) => {
    const names = [...selector.matchAll(/([#.])([\w-]+)/g)];
    const absent = names.filter(([, kind, name]) => (kind === "#" ? !ids.has(name!) : !classes.has(name!)));
    return absent.map(([whole]) => `names ${whole}, which isn't on the page outside a dialog or template`);
  });

  const inMain = open.filter((tag) => tag.id !== "" && tag.ancestors.some((t) => t.tag === "main"));
  const leftShowing = inMain.filter((tag) => {
    const isHidden = [tag, ...tag.ancestors].some((t) => isNamed(t, selectors) || t.id in allowed);
    const holdsHidden = open.some((other) => other.ancestors.includes(tag) && isNamed(other, selectors));
    return !isHidden && !holdsHidden;
  });
  return [...missing, ...leftShowing.map((tag) => `leaves #${tag.id} showing: name it in the rule, or allow it with a reason`)];
}

const ORIGIN = "https://example.com";
const HOST = "hide-rules@example.com";
const SESSION = "hide-rules-session";
const TOKEN = "be".repeat(16);
let eventId: number;

beforeAll(async () => {
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SESSION))), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST, Date.now() + 3600_000).run();
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, faces_enabled, welcome_note) VALUES (?, 'Hide rules', '2026-06-01', ?, ?, 1, 'Welcome, everyone') RETURNING id",
  )
    .bind(HOST, TOKEN, Date.now())
    .first<{ id: number }>();
  eventId = row!.id;
});

async function problemsOn(html: string, css: string, views: View[]): Promise<string[]> {
  const tags = await tagsOf(html);
  return views.flatMap((view) => {
    const selectors = hiddenBy(view.rule, css);
    if (!selectors) return [`${view.rule}: no rule that hides the main column`];
    return hideRuleProblems(tags, selectors, { ...ALWAYS_ALLOWED, ...view.allowed }).map((problem) => `${view.rule} ${problem}`);
  });
}

const viewsNamed = (...names: string[]) => VIEWS.filter((view) => names.includes(view.name));

describe("the views that hide the event page's main column", () => {
  it("hide everything else on a guest's page, and name only what is there", async () => {
    const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: { cookie: `guest_name=Ann; guest_id_${TOKEN}=hide-rules-guest` } });
    const html = await textWithCss(res);
    expect(await problemsOn(html, html, viewsNamed("albums", "found", "guestbook"))).toEqual([]);
  });

  it("hide everything else on the host's page, editing included, and name only what is there", async () => {
    const cookie = `session=${SESSION}; guest_name=Host`;
    const html = await textWithCss(await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: { cookie } }));
    // The host's page fetches the edit styles when they tap Edit event.
    const edit = await (await exports.default.fetch(`${ORIGIN}/host/events/${eventId}/edit`, { headers: { cookie } })).text();
    expect(await problemsOn(html, html + edit, viewsNamed("albums", "found", "guestbook", "editing"))).toEqual([]);
  });
});

const PAGE = (main: string) => `<body><a id="skip-link"></a><main>${main}</main><dialog id="sheet"><form id="moved"></form></dialog></body>`;
const RULE = (selectors: string) => `body.albums-open :is(${selectors}) { display: none; }`;
const ALBUMS = viewsNamed("albums");

describe("checking a hide rule against a page", () => {
  it("passes when the rule names everything in the main column, or a box around it", async () => {
    const html = PAGE('<div id="toolbar"><nav id="tabs"><button id="tab-a"></button></nav><button id="filter-btn"></button></div><div id="grid"><figure id="p1"></figure></div><article class="welcome" id="note"></article>');
    expect(await problemsOn(html, RULE("#filter-btn, #grid, .welcome, #skip-link"), ALBUMS)).toEqual([]);
  });

  it("fails on a new element in the main column that the rule doesn't name", async () => {
    const html = PAGE('<div id="grid"></div><button id="digest-open" hidden></button>');
    expect(await problemsOn(html, RULE("#grid"), ALBUMS)).toEqual(["body.albums-open leaves #digest-open showing: name it in the rule, or allow it with a reason"]);
  });

  it("fails when the rule names an id that moved into a dialog, or is gone", async () => {
    const html = PAGE('<div id="grid"></div>');
    expect(await problemsOn(html, RULE("#grid, #moved, #gone"), ALBUMS)).toEqual([
      "body.albums-open names #moved, which isn't on the page outside a dialog or template",
      "body.albums-open names #gone, which isn't on the page outside a dialog or template",
    ]);
  });

  it("fails when the view has no rule at all", async () => {
    expect(await problemsOn(PAGE(""), "", ALBUMS)).toEqual(["body.albums-open: no rule that hides the main column"]);
  });
});
