import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { BAR_CSS } from "../src/features/event-page/bar-styles";
import { EVENT_PAGE_CSS } from "../src/features/event-page/styles";
import { emailPage } from "../src/features/invites/views";
import { SHARED_CSS } from "../src/pages/styles";

const ORIGIN = "https://example.com";
const OPEN = "a7".repeat(16);
const LOCKED = "b7".repeat(16);
const UNREVEALED = "c7".repeat(16);
const HOST = "screens-host@example.com";
const SESSION = "screens-session";
const COVER_VIEWPORT = '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">';
const FADES_UNLESS_LESS_MOTION = "<style>@media (prefers-reduced-motion: no-preference) { @view-transition { navigation: auto; } }</style>";

let hostEventPath = "";

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function addEvent(token: string, passwordHash: string | null, revealMode: string): Promise<number> {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, password_hash, password_salt, reveal_mode) VALUES (?, 'Screens', '2026-06-01', ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(HOST, token, Date.now(), passwordHash, passwordHash, revealMode)
    .first<{ id: number }>();
  return row!.id;
}

function open(path: string, isHost = false): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}${path}`, { headers: isHost ? { cookie: `session=${SESSION}` } : {} });
}

beforeAll(async () => {
  hostEventPath = `/host/events/${await addEvent(OPEN, null, "now")}`;
  await addEvent(LOCKED, "00", "now");
  await addEvent(UNREVEALED, null, "manual");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await sha256(SESSION), HOST, Date.now() + 3_600_000).run();
});

describe("screens with a notch", () => {
  it.each([`/e/${OPEN}`, `/e/${LOCKED}`, `/e/${OPEN}/slideshow`, `/e/${UNREVEALED}/slideshow`, `/e/${"0".repeat(32)}`, "/demo", "/demo/slideshow", "/login", "/offline", "/privacy", "/terms"])(
    "lets %s use the whole screen, which gives the safe area insets a size",
    async (path) => {
      expect(await (await open(path)).text()).toContain(COVER_VIEWPORT);
    },
  );

  it("does the same on every host page", async () => {
    for (const path of ["/host", "/host/new", hostEventPath, `${hostEventPath}/cards`]) {
      expect(await (await open(path, true)).text(), path).toContain(COVER_VIEWPORT);
    }
    expect(await emailPage("Done", "You’re off the list.").text()).toContain(COVER_VIEWPORT);
  });

  it("keeps the open photo's text and buttons clear of a notch at the side", () => {
    expect(EVENT_PAGE_CSS).toContain("margin: 0; padding: 0 env(safe-area-inset-right) 0 env(safe-area-inset-left); border: 0; color: var(--fg); }");
  });

  it("keeps pages and fixed buttons clear of a notch at the side", async () => {
    expect(SHARED_CSS).toContain("html { padding-inline: env(safe-area-inset-left) env(safe-area-inset-right); }");
    expect(SHARED_CSS).toContain("margin: 0 auto; padding: calc(16px + env(safe-area-inset-top)) 16px calc(88px + env(safe-area-inset-bottom));");
    expect(SHARED_CSS).toContain("@media (max-width: 599px) { dialog.sheet { max-height: calc(100vh - 40px - env(safe-area-inset-top)); max-height: calc(var(--visible-height, 100dvh) - 40px - env(safe-area-inset-top)); } }");
    expect(BAR_CSS).toContain("right: calc(env(safe-area-inset-right) + max(var(--space-lg),");
    expect(BAR_CSS).toMatch(/#selectbar \{[^}]*calc\(env\(safe-area-inset-left\) \+ max/);
    expect(await (await open("/host", true)).text()).toContain("position: fixed; right: calc(16px + env(safe-area-inset-right)); bottom: calc(16px + env(safe-area-inset-bottom));");
  });

  it("leaves room for the notch once, not twice, when the host's bar sits above the header", () => {
    expect(EVENT_PAGE_CSS).toContain("body.event #admin-bar ~ #top { top: env(safe-area-inset-top); padding-top: 6px; }");
    expect(EVENT_PAGE_CSS).toContain("body.event #admin-bar ~ #top.compact::after { top: calc(-1 * env(safe-area-inset-top)); }");
  });

  it("keeps the slideshow's photos, controls and join card clear of it", async () => {
    const page = await (await open(`/e/${OPEN}/slideshow`)).text();
    expect(page).toContain("#stage { position: absolute; inset: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }");
    expect(page).toContain("#corner { margin: 0 0 env(safe-area-inset-bottom) env(safe-area-inset-left); }");
    expect(page).toContain("padding: calc(16px + env(safe-area-inset-top)) calc(16px + env(safe-area-inset-right)) 0 calc(16px + env(safe-area-inset-left));");
    const waiting = await (await open(`/e/${UNREVEALED}/slideshow`)).text();
    expect(waiting).toContain("#exit { margin: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) 0; }");
  });
});

describe("moving between host pages", () => {
  it("fades on every host page, unless the host asked for less motion", async () => {
    for (const path of ["/host", "/host/new", hostEventPath, `${hostEventPath}/cards`, "/login"]) {
      expect(await (await open(path, path !== "/login")).text(), path).toContain(FADES_UNLESS_LESS_MOTION);
    }
    expect(await emailPage("Done", "You’re off the list.").text()).toContain(FADES_UNLESS_LESS_MOTION);
    expect(await (await open(`/e/${OPEN}`)).text()).toContain(FADES_UNLESS_LESS_MOTION);
  });

  it("loads the script that skips the fade back into the same page before anything is drawn", async () => {
    for (const path of ["/host", hostEventPath, `${hostEventPath}/cards`]) {
      const page = await (await open(path, true)).text();
      const src = /<script src="(\/assets\/page-fade\.[0-9a-f]+\.js)"><\/script>/.exec(page)?.[1] ?? "";
      expect(page.indexOf(src), path).toBeLessThan(page.indexOf("<body"));
      const script = await (await open(src)).text();
      expect(script).toContain("pagereveal");
      expect(script).toContain("skipTransition()");
    }
  });
});

it("wraps the slideshow's controls along the top, with the highlights note under them", async () => {
  const page = await (await open(`/e/${OPEN}/slideshow`)).text();
  expect(page).toContain("#overhead { position: fixed; inset: 0 0 auto; display: flex; flex-direction: column;");
  expect(page).toContain("#controls { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px;");
  expect(page).toMatch(/<div id="overhead">\s*<div id="controls" hidden>[\s\S]*<p id="highlights-fallback" hidden>/);
});

it("floats the new photos button over the grid in a spot screen readers listen to", async () => {
  const page = await (await open(`/e/${OPEN}`)).text();
  expect(page).toMatch(/<div id="new-photos-spot" role="status">\s*<button type="button" id="new-photos" class="secondary" hidden><\/button>\s*<\/div>/);
  expect(page.indexOf('id="new-photos-spot"')).toBeGreaterThan(page.indexOf('id="toolbar"'));
  expect(EVENT_PAGE_CSS).toMatch(/#new-photos-spot \{ position: sticky;[^}]*height: 0; \}/);
  expect(EVENT_PAGE_CSS).toContain("body.event.selecting #new-photos:not([hidden]) { display: none; }");
});
