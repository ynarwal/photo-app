import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { homeLink } from "../src/core/html";
import { HOST_THEME_COLOUR } from "../src/core/host-layout";
import { SHARED_CSS } from "../src/pages/styles";
import { HOST_EVENT_CSS } from "../src/features/host-event-page/styles";

const ORIGIN = "https://example.com";

async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function appbarOf(html: string): string {
  return html.match(/<header class="appbar">([\s\S]*?)<\/header>/)![1]!;
}

function appbarRules(css: string): string[] {
  return Array.from(css.matchAll(/([^{}]*\.appbar[^{}]*)\{([^}]*)\}/g), (m) => m[2]!);
}

it("puts the wordmark in the sign-in page's top bar", async () => {
  const html = await (await exports.default.fetch(`${ORIGIN}/login`)).text();
  expect(appbarOf(html)).toBe(`<h1>Sign in</h1>${homeLink()}`);
});

it("puts the wordmark in the event list's top bar, beside the sign-out form", async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256("s-topbar"), "topbar@example.com", Date.now() + 3600_000)
    .run();
  const html = await (await exports.default.fetch(`${ORIGIN}/host`, { headers: { cookie: "session=s-topbar" } })).text();
  const bar = appbarOf(html);
  expect(bar).toContain(`<h1>Your events</h1>${homeLink()}`);
  expect(bar).toContain('action="/logout"');
  expect(bar).not.toContain('class="back"');
});

it("keeps cobalt out of every top bar rule", () => {
  const rules = appbarRules(SHARED_CSS + HOST_EVENT_CSS);
  expect(rules.length).toBeGreaterThan(0);
  for (const rule of rules) {
    expect(rule).not.toContain("--wrapper-cobalt");
    expect(rule).not.toContain("--print-white");
    expect(rule).not.toContain("uppercase");
  }
});

it("draws the host top bar as a 56px frosted material bar with a hairline under it", () => {
  expect(SHARED_CSS).toContain("body.host .appbar { position: relative; display: grid; grid-template-columns: max-content 1fr auto; grid-template-rows: 56px;");
  expect(SHARED_CSS).toContain("padding: env(safe-area-inset-top) var(--pad) 0; background: var(--material); color: var(--fg); border-bottom: 0; -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); }");
  expect(SHARED_CSS).toContain("body.host .appbar::after { content: \"\"; position: absolute; inset: calc(56px + env(safe-area-inset-top)) 0 auto; border-top: 1px solid var(--hairline); }");
  expect(SHARED_CSS).toContain("body.host .appbar .back { gap: 4px; width: auto; max-width: 100%; margin-left: -8px; padding-right: 12px; border-radius: var(--radius-button); color: var(--fg); font: 600 14px/1.2 var(--font); text-decoration: none; }");
  expect(SHARED_CSS).toContain("body.host .appbar :focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }");
});

it("sets the host page title in sentence-case Page title type on its own row", () => {
  expect(SHARED_CSS).toContain("body.host .appbar h1 { grid-row: 2; grid-column: 1 / -1; margin: var(--space-lg) 0 var(--space-sm); color: var(--fg); font: 300 40px/1.04 var(--font-display); letter-spacing: normal; text-transform: none;");
  expect(SHARED_CSS).toContain("@media (max-width: 599px) { body.host .appbar h1 { font-size: 34px; } }");
});

it("sets the event page's count and meta lines in Small muted type under the title", () => {
  expect(HOST_EVENT_CSS).toContain(".appbar .counter { grid-row: 3; grid-column: 1; margin-right: 6px; color: var(--muted); font: 500 13px/1.45 var(--mono); font-variant-numeric: tabular-nums; }");
  expect(HOST_EVENT_CSS).toContain(".appbar .dateline { grid-row: 3; grid-column: 2 / -1; margin: 0; color: var(--muted); font: 400 13px/1.45 var(--font); }");
  expect(HOST_EVENT_CSS).toContain(".appbar .last-photo { grid-row: 4; grid-column: 1 / -1; margin: 0; color: var(--muted); font: 400 13px/1.45 var(--font); }");
});

it("lets host inputs and switches use the shared Studio looks", () => {
  expect(SHARED_CSS).not.toContain("body.host input:focus");
  expect(SHARED_CSS).not.toContain('body.host input[role="switch"]');
  expect(SHARED_CSS).not.toContain("body.host input:not(");
});

it("lays the sign-in page out as one 380px column with a Lead line and a large primary button", () => {
  expect(SHARED_CSS).toContain("body.host.auth > main { box-sizing: content-box; max-width: 380px;");
  expect(SHARED_CSS).toContain("body.host.auth > main > p { margin: 0; color: var(--muted); font: 400 17px/1.5 var(--font);");
  expect(SHARED_CSS).toContain('body.host.auth > main > form button[type="submit"] { width: 100%; min-height: 52px; margin: var(--space-md) 0 0; border-radius: var(--radius-button); font: 600 17px/1 var(--font); }');
  expect(SHARED_CSS).toContain("body.host.auth > main a { color: var(--fg); text-decoration: underline;");
});

it("colours the phone's status bar on host pages with the Studio ground", () => {
  expect(HOST_THEME_COLOUR).toBe("#0f0f0f");
});
