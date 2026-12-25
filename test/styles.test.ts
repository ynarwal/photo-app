import { textWithCss } from "./stylesheet";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { SHARED_CSS } from "../src/pages/styles";
import { EVENT_PAGE_CSS } from "../src/features/event-page/styles";
import { GUESTBOOK_CSS } from "../src/features/guestbook/views";

it("scales down and darkens the shutter when pressed, without scaling for reduced motion", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("body.event #add:active { transform: scale(0.94); filter: brightness(0.85); }");
  expect(page).toContain("body.event #add:active { transform: none; }");
});

it("crossfades page navigations, honours reduced motion, and gives grid tiles a background", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("prefers-reduced-motion: reduce) { ::view-transition-group");
  expect(page).toContain("body.event #grid figure { min-width: 0; background: var(--line); aspect-ratio: 1; content-visibility: auto; contain-intrinsic-size: auto 120px; }");
});

it("develops arriving photos in, fades them under reduced motion, and shrinks and greys uploading tiles", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("figure.arrived img.loaded { animation: develop var(--dur-develop) var(--ease); }");
  expect(page).toContain("@keyframes develop { from { opacity: 0; transform: scale(0.88); filter: grayscale(1) brightness(1.5); border-radius: 8px; } 45% { opacity: 1; } }");
  expect(page).toContain("@keyframes arrive { from { opacity: 0; } }");
  expect(page).toContain("@media (prefers-reduced-motion: reduce) { dialog.sheet { animation: none; } figure.arrived img.loaded { animation: arrive 200ms ease-out; } }");
  expect(page).toContain("@media (prefers-reduced-motion: no-preference) { button.open:active img { transform: scale(0.96); transition-duration: var(--dur-fast); } }");
  expect(page).toContain(".uploading img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; transform: scale(0.82); border-radius: 8px; filter: grayscale(calc(1 - var(--p, 0))) opacity(calc(0.32 + 0.68 * var(--p, 0)));");
  expect(page).toContain(".uploading .cloud .ring { transform: rotate(-90deg); transform-origin: 14px 14px; stroke: var(--fg); stroke-width: 2; }");
  expect(page).toContain(".uploading[data-state=\"failed\"] .cloud svg { stroke: var(--danger-text); }");
  expect(page).toContain("button.open[aria-pressed=\"true\"] .check { background: var(--accent); border-color: var(--accent); }");
  expect(page).toContain(".day-divider { grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: baseline; margin: 0; padding: 20px 16px 10px; border-top: 1px solid var(--hairline); color: var(--fg); font: 600 13px/16px var(--font); }");
  expect(page).toContain("#selectbar span { flex-basis: 100%; text-align: center; font: 600 13px/18px var(--font); font-variant-numeric: tabular-nums; }");
  expect(page).toContain("background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); color: var(--fg); font: 600 14px/20px var(--font); box-shadow: var(--shadow-2); }");
});

it("shows a zoom-in cursor on grid photos with a fine pointer, but not in select mode", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("@media (pointer: fine) {\n  #grid button.open { cursor: zoom-in; }\n  body.selecting #grid button.open { cursor: default; }\n}");
});

it("uses dvh after a vh fallback for the viewer, auth pages and comments panel", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("max-height: 72vh; max-height: 72dvh;");
  expect(page).toContain("min-height: 100vh; min-height: 100dvh;");
  expect(page).toContain("max-height: 100vh; max-height: 100dvh;");
});

it("makes the open button a block so no strip shows under grid photos", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("button.open { display: block; width: 100%;");
});

it("fades thumbnails in over 150ms and turns the fade off for reduced motion", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("button.open img.thumb:not(.loaded) { opacity: 0; }");
  expect(page).toContain("button.open img.thumb.fade { transition: transform 0.1s, opacity 150ms ease-out; }");
  expect(page).toContain("@media (prefers-reduced-motion: reduce) { button.open img, button.open img.thumb.fade { transition: none; } }");
});

it("dims tiles and highlights viewer pills and setting rows when pressed, without the grey tap highlight", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("button.open:active img { filter: brightness(0.8); }");
  expect(page).toContain("#viewer .pill:active { background: rgba(255, 255, 255, 0.1); }");
  expect(page).toContain(".settings-group .setting-row:active { background: var(--line); }");
  expect(page).toContain("button.open, #viewer .pill, .settings-group .setting-row { -webkit-tap-highlight-color: transparent; }");
});

it("pops the like heart over 200ms when pressed and not for reduced motion", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain('button.like[aria-pressed="true"] svg { fill: currentColor; animation: like-pop 200ms ease-out; }');
  expect(page).toContain("@keyframes like-pop { 50% { transform: scale(1.35); } }");
  expect(page).toContain('@media (prefers-reduced-motion: reduce) { button.like[aria-pressed="true"] svg { animation: none; } }');
});

it("gives the frame counter a four-digit minimum width with tabular numbers", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  const rule = page.split("\n").find((line) => line.startsWith("#counter {"));
  expect(rule).toContain("min-width: 4ch;");
  expect(rule).toContain("font-variant-numeric: tabular-nums;");
});

it("draws the guest header as bar material with no coloured line, and a quiet meta line", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  const lines = page.split("\n");
  const top = lines.find((line) => line.startsWith(".phone #top, body.event #top { --pad:"));
  expect(top).toContain("padding: calc(6px + env(safe-area-inset-top)) var(--pad) 10px;");
  expect(top).toContain("border-top: var(--brand-line, 0);");
  expect(page).not.toContain("--brand-line:");
  expect(page).toContain("body.event #top::after { content: \"\"; position: absolute; inset: 0; z-index: -1; background: var(--material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); }");
  expect(lines.find((line) => line.startsWith("#counter {"))).toContain("color: var(--fg); font: 500 13px/16px var(--mono);");
  expect(page).toContain("#dateline { order: 2; margin: 0; color: var(--muted); font: 400 13px/16px var(--font); }");
  expect(page).toContain('#dateline::after { content: ""; display: inline-block; vertical-align: middle; width: 2px; height: 2px; margin-left: 6px; border-radius: 50%; background: var(--faint); }');
  expect(page).toContain(".live-dot { order: 3; flex: none; margin-left: 3px; width: 6px; height: 6px; border-radius: 50%; background: var(--live); box-shadow: 0 0 0 3px color-mix(in srgb, var(--live) 22%, transparent); animation: live-pulse 2.4s var(--ease) infinite; }");
  expect(page).toContain("@media (prefers-reduced-motion: reduce) { .live-dot { animation: none; } }");
  expect(page).toContain(".count-word { order: 5; color: var(--muted);");
  expect(page).toContain("body.event #top.compact { padding-bottom: var(--space-sm); border-bottom-color: var(--hairline); }");
  expect(page).toContain("body.event #top.compact h1 { -webkit-line-clamp: 1; line-clamp: 1; font-size: 15px; }");
  expect(page).toContain("background: var(--gold); color: var(--on-gold); font: 500 12px/1 var(--mono); font-variant-numeric: tabular-nums; vertical-align: middle; }");
});

it("sets tabular figures on the like, comment, photo and upload counts", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  const lines = page.split("\n");
  for (const start of ["button.like {", "#viewer .pill.like {", "#comments-btn-count {", "#count {", "#status {"]) {
    const rule = lines.find((line) => line.startsWith(start));
    expect(rule, start).toContain("font-variant-numeric: tabular-nums;");
  }
});

it("serves the shared CSS from a hashed URL with a forever cache, and pages link it", async () => {
  const page = await (await exports.default.fetch("https://example.com/login")).text();
  const href = /<link rel="stylesheet" href="(\/assets\/styles\.[0-9a-f]+\.css)">/.exec(page)?.[1];
  expect(href).toBeDefined();
  expect(page).not.toContain("min-height: 44px");

  const css = await exports.default.fetch(`https://example.com${href}`);
  expect(css.status).toBe(200);
  expect(css.headers.get("content-type")).toContain("text/css");
  expect(css.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  expect(await css.text()).toContain("min-height: 44px");

  const stale = await exports.default.fetch("https://example.com/assets/styles.00000000.css");
  expect(stale.status).toBe(404);
});

it("links the served stylesheet from the landing, sign-in, offline and not-found pages", async () => {
  for (const path of ["/", "/login", "/offline", "/no-such-page"]) {
    const page = await (await exports.default.fetch(`https://example.com${path}`)).text();
    const href = /<link rel="stylesheet" href="(\/assets\/styles\.[0-9a-f]+\.css)">/.exec(page)?.[1];
    expect(href, path).toBeDefined();
    const css = await exports.default.fetch(`https://example.com${href}`);
    expect(css.status, path).toBe(200);
    await css.arrayBuffer();
  }
});

it("serves each feature's rules in the same stylesheet, after the shared rules", async () => {
  const page = await (await exports.default.fetch("https://example.com/login")).text();
  const href = /<link rel="stylesheet" href="(\/assets\/styles\.[0-9a-f]+\.css)">/.exec(page)?.[1];
  const css = await (await exports.default.fetch(`https://example.com${href}`)).text();
  expect(css.startsWith(SHARED_CSS)).toBe(true);
  const featureCss = css.slice(SHARED_CSS.length);
  expect(featureCss).toContain("#gb-list li {");
  expect(featureCss).toContain(".invited li {");
  expect(featureCss).toContain("dialog.sheet .invited form { flex: none; margin: 0; }");
  expect(featureCss).toContain(".pending-photo span {");
  expect(featureCss).toContain("#digest .row {");
  expect(featureCss).toContain("#selectbar span {");
  expect(featureCss).toContain("button.star svg {");
  expect(featureCss).toContain("#comments .avatar {");
  expect(featureCss).toContain("#viewer .who-box {");
  expect(featureCss).toContain("#expiry-sheet a.button {");
  expect(featureCss).toContain(".warn {");
  expect(featureCss).toContain(".row-wrap .tags small {");
  expect(featureCss).toContain(".settings-group .setting-row:active {");
  expect(featureCss).toContain("dialog.sheet legend.visually-hidden {");
  expect(featureCss).toContain(".held-photo span {");
  expect(featureCss).toContain("small.pending svg {");
  expect(featureCss).toContain(".uploading .cloud .ring {");
  expect(featureCss).toContain("body.event #me-count {");
  expect(featureCss).toContain("#album-pick-list button {");
  expect(featureCss).toContain(".day-divider[hidden] {");
  expect(featureCss).toContain(".add-label {");
  expect(featureCss).toContain("#stage #placeholder.sized {");
  expect(featureCss).toContain("dialog.sheet.springing {");
  expect(featureCss).toContain("body.event #add:active {");
});

it("fills tabs, chips and quiet buttons while a finger is on them", () => {
  const rule = SHARED_CSS.match(/^:is\((.*)\):not\(\[aria-pressed="true"\], \[aria-current\]\):active \{ background: color-mix\(in srgb, var\(--fg\) 10%, transparent\); \}$/m);
  for (const control of [".tab", ".chip", "button.sheet-close", "#select-toggle", "#filter-btn"]) expect(rule?.[1]?.split(", ")).toContain(control);
});

it("serves the shared stylesheet on the login page",async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("<style>");
  expect(page).toContain("min-height: 44px");
  expect(page).toContain("font-size: 16px");
});

it("themes pages with dark and light palettes, pill buttons and an accent focus border", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("--accent:");
  expect(page).toContain("prefers-color-scheme: light");
  expect(page).toContain("border-radius: 999px");
  expect(page).toContain("input:focus { outline: none; border-color: var(--accent); }");
});

function channel(hex: string, start: number) {
  const c = parseInt(hex.slice(start, start + 2), 16) / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string) {
  return 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
}

function contrast(a: string, b: string) {
  const hi = Math.max(luminance(a), luminance(b));
  const lo = Math.min(luminance(a), luminance(b));
  return (hi + 0.05) / (lo + 0.05);
}

function vars(block: string) {
  return Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6}|var\(--[\w-]+\))/gi)].map((m) => [m[1], m[2]]));
}

function resolve(all: Record<string, string>, name: string): string {
  const value = all[name];
  if (value === undefined) throw new Error(`--${name} is not defined`);
  const ref = value.match(/^var\(--([\w-]+)\)$/)?.[1];
  return ref ? resolve(all, ref) : value;
}

it("keeps accent fills and links at 4.5:1 contrast in both schemes", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  const dark = vars(page.match(/^:root \{[^\n]*$/gm)!.join("\n"));
  const light = { ...dark, ...vars(page.match(/prefers-color-scheme: light\) \{[^\n]*$/m)![0]) };
  for (const v of [dark, light]) {
    const color = (name: string) => resolve(v, name);
    expect(contrast(color("accent-fg"), color("accent"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color("link"), color("bg"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color("fg"), color("bg"))).toBeGreaterThanOrEqual(4.5);
  }
});

it("lifts raised surfaces above the page in light mode with readable muted text", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  const dark = vars(page.match(/^:root \{[^\n]*$/gm)!.join("\n"));
  const light = { ...dark, ...vars(page.match(/prefers-color-scheme: light\) \{[^\n]*$/m)![0]) };
  const raised = resolve(light, "raised");
  expect(raised).toBe("#fdfdfd");
  expect(luminance(raised)).toBeGreaterThan(luminance(resolve(light, "bg")));
  expect(contrast(resolve(light, "muted"), raised)).toBeGreaterThanOrEqual(4.5);
});


it("keeps every documented text and background pair at 4.5:1 in both themes", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  const dark = vars(page.match(/^:root \{[^\n]*$/gm)!.join("\n"));
  const light = { ...dark, ...vars(page.match(/prefers-color-scheme: light\) \{[^\n]*$/m)![0]) };
  for (const [theme, v] of [["dark", dark], ["light", light]] as const) {
    const color = (name: string) => resolve(v, name);
    const pairs: [string, string, string][] = [
      ["muted on page", color("muted"), color("bg")],
      ["muted on raised sheet", color("muted"), color("raised")],
      ["initial on cover tile", color("fg"), color("line")],
      ["danger text on page", color("danger-text"), color("bg")],
      ["viewer delete on viewer bar", color("void-red"), color("counter-black")],
      ["confirm delete on delete sheet", color("void-red"), color("counter-black")],
      ["welcome text", color("fg"), color("bg")],
      ["welcome heading", color("muted"), color("bg")],
    ];
    for (const [name, fg, bg] of pairs) {
      expect(contrast(fg, bg), `${theme}: ${name}`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

const SOURCE_FILES = import.meta.glob<string>("../src/**/*.ts", { query: "?raw", import: "default", eager: true });
const DESIGN_PALETTE = new Set(
  ["#0f0f0f", "#f8f8f8", "#1f1f1f", "#fdfdfd", "#3a3a3a", "#0fb6ac", "#ffffff", "#282828", "#eeeeee", "#303030", "#e8e8e8", "#1b1b1b", "#b4b4b4", "#585858", "#989898", "#666666", "#5c5c5c", "#929292", "#e4e4e4", "#ffba00", "#ffc700", "#0b0903", "#8ed3cc", "#035d57", "#f37e61", "#b23b1d", "#000000", "#666666", "#e4e5e8", "#1b1b1b", "#585858"],
);
const PLAIN_BLACK_WHITE = new Set(["#000", "#fff", "#000000", "#ffffff"]);

it("uses only DESIGN.md palette colours in the source", () => {
  const strays: string[] = [];
  for (const [file, source] of Object.entries(SOURCE_FILES)) {
    for (const [hex] of source.matchAll(/(?<=[:=]\s*["']?)#[0-9a-fA-F]{3,8}\b(?![\w-])/g)) {
      const lower = hex.toLowerCase();
      if (!DESIGN_PALETTE.has(lower) && !PLAIN_BLACK_WHITE.has(lower)) strays.push(`${file} ${hex}`);
    }
  }
  expect(strays).toEqual([]);
});

it("keeps the retired palette variables out of the stylesheet", () => {
  const styles = Object.entries(SOURCE_FILES).find(([file]) => file.endsWith("pages/styles.ts"))![1];
  expect(styles).not.toContain("--warn");
  expect(styles).not.toMatch(/#(f91880|f5a623|9db4f5|1d9bf0|1470b4|f4212e)/i);
});

it("gives pill links the same focus outline as buttons", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/"));
  expect(page).toContain("a.cta:focus-visible");
  expect(page).toContain("a.pill:focus-visible");
});

it("keeps the text of date inputs in the middle of the field on iOS Safari", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  const everyField = page.indexOf('input:not([type="checkbox"]) { display: block;');
  const dates = page.indexOf('input:is([type="date"], [type="datetime-local"]) { display: flex; align-items: center; appearance: none; -webkit-appearance: none; min-width: 0; }');
  expect(everyField).toBeGreaterThan(-1);
  expect(dates).toBeGreaterThan(everyField);
});

it("keeps date inputs inside their card and left-aligned on iOS Safari", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain('input[type="date"] { appearance: none; -webkit-appearance: none; min-width: 0; text-align: left; }');
  expect(page).toContain('input[type="date"]::-webkit-date-and-time-value { text-align: left; margin: 0; }');
});

it("serves the shared stylesheet on the landing page", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/"));
  expect(page).toContain("min-height: 44px");
});

it("keeps the viewer comment button compact so the input fills the row", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("#comment-form button { width: auto; flex: none;");
  expect(page).toContain("#comment-form input { flex: 1; min-width: 0;");
});

it("styles the viewer buttons evenly: red delete, no underline, readable comment delete, primary Post", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("#viewer #delete { color: var(--void-red); border-color: var(--void-red); }");
  expect(page).toContain("#delete-sheet .danger { background: color-mix(in srgb, var(--void-red) 12%, transparent); color: var(--void-red);");
  expect(page).toContain("#viewer a.pill { text-decoration: none; }");
  expect(page).toContain("font-size: 12px; background: transparent; color: var(--muted-dark);");
  expect(page).toContain("#comment-form button { width: auto; flex: none; min-height: 44px; margin: 0; background: var(--fg);");
});

it("hides the empty-state prompt while the first photo uploads and rings focused inputs", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("body.event #roll:has(.uploading) ~ #empty { display: none; }");
  expect(page).toContain("body :is(input, textarea):focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }");
});

it("sets sheet legends in the body face and hides the reveal sheet legend visually", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  const rule = page.split("\n").find((line) => line.startsWith("dialog.sheet legend {"));
  expect(rule).toBeDefined();
  expect(rule).not.toContain("--muted-dark");
  expect(rule).not.toContain("--font-wrapper");
  expect(rule).not.toContain("uppercase");
  expect(page).toContain("dialog.sheet legend.visually-hidden { position: absolute;");
  const { RevealForm } = await import("../src/features/reveal");
  const html = String(RevealForm({ eventId: 1, columns: { reveal_mode: "now", reveal_at: null } }));
  expect(html).toContain('<legend class="visually-hidden">When guests see photos</legend>');
});

it("shows a grabber bar on phone bottom sheets and hides it on wide screens", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain('dialog.sheet::before, #delete-sheet::before { content: ""; position: absolute; top: var(--space-sm);');
  expect(page).toContain("@media (min-width: 600px) {\n  dialog.sheet::before, #delete-sheet::before { display: none; }");
});

it("fades the end of the event tab row so a tab cut off by the filter and Select buttons reads as scrollable", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("width: var(--space-lg); border-radius: 0 var(--radius-pill) var(--radius-pill) 0; background: linear-gradient(to right, transparent, var(--surface-2)); pointer-events: none; }");
});

it("keeps the shutter and selected tab visible in forced colours mode", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  const forced = page.slice(page.indexOf("@media (forced-colors: active)"));
  expect(forced).toContain("body.event #add { background: ButtonFace; color: ButtonText; border: 4px solid ButtonText;");
  expect(forced).toContain("body.event #add svg { stroke: ButtonText; }");
  expect(forced).toContain('body.event .tab[aria-pressed="true"]');
  expect(forced).toContain("border: 2px solid ButtonText;");
  expect(forced).toContain("outline: 2px solid Highlight;");
});

it("prints information pages as black text on white without the band or footer", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/privacy"));
  const print = page.slice(page.indexOf("@media print {\n  body.info"));
  expect(print).toContain("body.info { background: #fff; color: #000; }");
  expect(print).toContain("body.info .band { background: none; color: #000;");
  expect(print).toContain("body.info :is(footer, button, nav) { display: none; }");
  expect(print).toContain("body.info .band .wordmark { display: none; }");
});

it("sets the wordmark in lowercase Albert Sans with gold dots", () => {
  expect(SHARED_CSS).toContain(".wordmark { font: 600 17px/1 var(--font); letter-spacing: -0.02em; text-transform: lowercase; color: var(--fg); white-space: nowrap; }");
  expect(SHARED_CSS).toContain(".wordmark .wm-dot { color: var(--gold); }");
});

it("restyles the information pages in Studio type under a hairline wordmark row", async () => {
  for (const path of ["/privacy", "/terms"]) {
    const page = await (await exports.default.fetch(`https://example.com${path}`)).text();
    expect(page, path).toContain(".info .band { margin: 0; padding: 0; }");
    expect(page, path).toContain(".info .band .wordmark { display: flex; align-items: center; height: calc(56px + env(safe-area-inset-top)); padding: env(safe-area-inset-top) var(--pad) 0; border-bottom: 1px solid var(--hairline); }");
    expect(page, path).toContain(".info .band h1 { margin: var(--space-xl) var(--pad) 0; font: 300 40px/1.04 var(--font-display); letter-spacing: normal;");
    expect(page, path).toContain("@media (max-width: 599px) { .info .band h1 { font-size: 34px; } }");
    expect(page, path).toContain(".info main h2 { margin: var(--space-xl) 0 var(--space-sm); font: 600 20px/1.25 var(--font); letter-spacing: -0.02em;");
    expect(page, path).toContain(".info main p, .info main li { max-width: 40rem; line-height: 1.6;");
    expect(page, path).toContain(".info .updated { margin-top: var(--space-sm); color: var(--faint); font-size: 13px; line-height: 1.5; }");
    expect(page, path).toMatch(/<\/main><footer><a class="wordmark" href="\/">[\s\S]*<\/footer><\/body>/);
    expect(page, path).not.toContain("--wrapper-cobalt");
    expect(page, path).not.toContain("uppercase");
  }
});

it("uses the full text colour for muted text and stronger lines when more contrast is asked for", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("@media (prefers-contrast: more) { :root { --muted: var(--fg);");
  expect(page).toContain("--line-dark: #989898;");
});

it("sets the light table tokens: neutral grounds, gold, live teal and motion that shortens for reduced motion", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  const dark = vars(page.match(/^:root \{[^\n]*$/gm)!.join("\n"));
  const light = { ...dark, ...vars(page.match(/prefers-color-scheme: light\) \{[^\n]*$/m)![0]) };
  expect(resolve(dark, "bg")).toBe("#0f0f0f");
  expect(resolve(dark, "raised")).toBe("#1f1f1f");
  expect(resolve(light, "bg")).toBe("#f8f8f8");
  expect(resolve(light, "raised")).toBe("#fdfdfd");
  expect(resolve(light, "live")).toBe("#0fb6ac");
  expect(resolve(light, "switch-on")).toBe("#035d57");
  expect(resolve(dark, "switch-on")).toBe("#0fb6ac");
  expect(resolve(light, "switch-key")).toBe("#ffffff");
  expect(contrast(resolve(dark, "switch-key"), resolve(dark, "surface-2")), "the key of a switch that is off, in dark mode").toBeGreaterThanOrEqual(3);
  expect(resolve(dark, "flash-yellow")).toBe("#ffba00");
  expect(resolve(light, "danger-text")).toBe("#b23b1d");
  expect(page).toContain("--ease-sheet: cubic-bezier(0.32, 0.72, 0, 1);");
  expect(page).toContain("--shadow-sheet: 0 -1px 0 rgba(255, 255, 255, 0.12), 0 -20px 60px -20px rgba(0, 0, 0, 0.8);");
  expect(page).toContain("@media (prefers-reduced-motion: reduce) { :root { --dur-base: 120ms; --dur-sheet: 160ms; --dur-slow: 160ms; --dur-develop: 200ms; } }");
  expect(page).toContain("--faint: var(--fg); --muted-dark: var(--print-white); --muted-light: var(--ink); --line-dark: #989898; --line-light: #666666;");
});

it("keeps form fields at 16px so iOS does not zoom, under the 15px body", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("input, button, textarea, select { font: inherit; font-size: 16px;");
  expect(FEATURE_STYLES["../src/features/host-event-page/styles.ts"]).toContain("textarea { display: block; width: 100%; margin-top: 4px; padding: 8px 12px; font: inherit; font-size: 16px;");
});

const FEATURE_STYLES = import.meta.glob<string>(
  ["../src/features/host-event-page/styles.ts", "../src/features/challenges/views.tsx", "../src/features/guestbook/views.tsx", "../src/pages/not-found.ts"],
  { query: "?raw", import: "default", eager: true },
);

it("colours danger text with the theme-following danger colour", () => {
  expect(FEATURE_STYLES["../src/features/challenges/views.tsx"]).toContain("#challenge-list li button.remove { color: var(--danger-text); }");
  expect(FEATURE_STYLES["../src/features/guestbook/views.tsx"]).toContain("#gb-list button.remove:hover { color: var(--danger-text); }");
  const host = FEATURE_STYLES["../src/features/host-event-page/styles.ts"];
  expect(host).toContain(".settings-group .setting-row.destructive svg:not(.chevron) { color: var(--danger-text); }");
  expect(host).toContain(".welcome-form .char-count.near-limit { color: var(--danger-text); }");
  expect(FEATURE_STYLES["../src/pages/not-found.ts"]).toContain(".not-found .label::before { content: \"\"; flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--danger-text); }");
});

it("draws the guest tabs as quiet labels with the selected one as a raised key", () => {
  expect(SHARED_CSS).toContain(
    ".phone .tab, body.event .tab, body.host .tabs a { min-height: 44px; padding: 0 14px; border: 0; border-radius: var(--radius-pill); background: transparent; color: var(--muted); font: 600 13px/1.25 var(--font); letter-spacing: normal; text-transform: none; }",
  );
  expect(SHARED_CSS).toContain(".phone .tab:hover, body.event .tab:hover, body.host .tabs a:hover { color: var(--fg); }");
  expect(SHARED_CSS).toContain(
    '.phone .tab[aria-pressed="true"], body.event .tab[aria-pressed="true"], body.host .tabs a[aria-current] { background: var(--surface-3); box-shadow: var(--shadow-key); color: var(--fg); }',
  );
});

it("makes the filter and select buttons quiet and the chips Surface 1 pills", () => {
  expect(EVENT_PAGE_CSS).toMatch(/#select-toggle \{[^}]*background: transparent; color: var\(--muted\); border: 0; font: 600 14px\/1 var\(--font\); \}/);
  expect(EVENT_PAGE_CSS).toMatch(/body\.event #filter-btn \{[^}]*background: transparent; color: var\(--muted\); border: 0; \}/);
  expect(EVENT_PAGE_CSS).toContain("body.event :is(#select-toggle, #filter-btn):hover { background: var(--surface-2); color: var(--fg); }");
  expect(EVENT_PAGE_CSS).toContain(
    "body.event .chip { position: relative; width: auto; min-height: 36px; margin: 0; padding: 0 14px; border: 1px solid var(--hairline); border-radius: var(--radius-pill); background: var(--raised); color: var(--fg); font: 600 13px/1.25 var(--font); }",
  );
});

it("sets the welcome note as a full-width letter above the photos, not a cobalt tile", () => {
  const welcome = EVENT_PAGE_CSS.match(/\n\.welcome \{[^}]*\}/)![0];
  expect(welcome).toContain("grid-column: 1 / -1;");
  expect(welcome).toContain("padding: 22px 20px 20px 22px; color: var(--fg);");
  expect(welcome).not.toContain("background");
  expect(EVENT_PAGE_CSS).toContain("font: 400 22px/1.32 var(--font); letter-spacing: -0.01em; text-wrap: balance; text-indent: -0.42em; }");
  expect(EVENT_PAGE_CSS).toContain('.welcome p::before { content: "“"; } .welcome p::after { content: "”"; }');
  expect(EVENT_PAGE_CSS).toContain(".welcome h2 { margin: 0; padding-block: 14px; color: var(--muted); font: 600 13px/1.25 var(--font); }");
  expect(EVENT_PAGE_CSS).not.toContain("grid-row: span 2");
});

it("fills the Add photos button with gold and a low shadow, on a frosted bottom bar", () => {
  expect(SHARED_CSS).toContain(
    "body.event #add { grid-column: 2; grid-row: 1; width: 72px; height: 72px; min-height: 72px; border: 0; background: var(--gold); color: var(--on-gold); box-shadow: var(--shadow-add);",
  );
  expect(SHARED_CSS).toContain("body.event #add svg { width: 28px; height: 28px; stroke-width: 2; }");
  expect(SHARED_CSS).toContain(
    "padding: 8px var(--space-md) calc(8px + env(safe-area-inset-bottom)); background: var(--material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); border-top: 1px solid var(--hairline); }",
  );
  expect(EVENT_PAGE_CSS).toContain("height: 2px; background: var(--gold); transition: width var(--dur-base) var(--ease);");
  expect(EVENT_PAGE_CSS).toContain("color: var(--muted); font: 500 12px/1.4 var(--mono); font-variant-numeric: tabular-nums; }");
});

it("draws the name as a Studio avatar with a mono count badge, and the camera and Download all as secondary circles", () => {
  expect(EVENT_PAGE_CSS).toContain("body.event #me-initial { background: var(--line); box-shadow: none; font: 600 18px/1 var(--font); }");
  expect(EVENT_PAGE_CSS).toContain("body.event #me:not([aria-label]) #me-initial { border: 1px dashed var(--faint); background: transparent; }");
  expect(EVENT_PAGE_CSS).toContain("height: 18px; padding: 0 5px; border-radius: var(--radius-pill); background: var(--raised); border: 1px solid var(--hairline); color: var(--fg); font: 500 11px/16px var(--mono);");
  expect(EVENT_PAGE_CSS).toContain("width: 44px; height: 44px; border-radius: var(--radius-pill); border: 1px solid var(--hairline); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); }");
  expect(EVENT_PAGE_CSS).toContain("border: 1px solid var(--hairline); border-radius: var(--radius-pill); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); transition: transform 0.1s, filter 0.1s; }");
  expect(EVENT_PAGE_CSS).toContain("background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); color: var(--fg); font: 600 14px/20px var(--font);");});

it("keeps the photo viewer dark on black with a frosted close button, a gradient bar and quiet pills", () => {
  expect(EVENT_PAGE_CSS).toContain("#viewer { color-scheme: dark; --bg: #0f0f0f; --fg: #e8e8e8; --raised: #1f1f1f; --surface-2: #282828; --surface-3: #3a3a3a; --muted: #b4b4b4; --faint: #989898; --dim: #5c5c5c; --line: #303030; --accent: var(--fg); --accent-fg: var(--bg); --danger-text: #f37e61; --hairline: rgba(255, 255, 255, 0.12); --hairline-strong: rgba(255, 255, 255, 0.2); --toast-material: rgba(58, 58, 58, 0.92); --scrim: rgba(0, 0, 0, 0.62); --shadow-key: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 0 rgba(0, 0, 0, 0.56), 0 2px 3px rgba(0, 0, 0, 0.32); --shadow-2: 0 0 0 0.5px rgba(255, 255, 255, 0.08), 0 1px 1px rgba(0, 0, 0, 0.16), 0 3px 5px rgba(0, 0, 0, 0.2), 0 12px 20px rgba(0, 0, 0, 0.24), 0 32px 48px rgba(0, 0, 0, 0.28); --shadow-3: var(--shadow-2); --shadow-sheet: 0 -1px 0 rgba(255, 255, 255, 0.12), 0 -20px 60px -20px rgba(0, 0, 0, 0.8); }");
  expect(EVENT_PAGE_CSS).toContain("#viewer { background: color-mix(in srgb, var(--photo-ground) calc(var(--fade, 1) * 100%), transparent); }");
  expect(EVENT_PAGE_CSS).toContain("left: 12px; z-index: 1; width: 44px; height: 44px; padding: 0; margin: 0; border-radius: 50%; border: 0; background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); color: var(--fg);");
  expect(EVENT_PAGE_CSS).toContain("width: 44px; height: 44px; margin: -22px 0 0; padding: 0; border: 0; border-radius: 50%; background: var(--toast-material); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); color: var(--fg); transition: opacity var(--dur-base) var(--ease); }");
  expect(EVENT_PAGE_CSS).toContain("background: linear-gradient(to bottom, transparent, rgba(0, 0, 0, 0.6)); transition: opacity var(--dur-base) var(--ease); }");
  expect(EVENT_PAGE_CSS).toContain("#viewer-bar.away { opacity: 0; visibility: hidden; transition: opacity var(--dur-base) var(--ease), visibility 0s var(--dur-base); }");
  expect(EVENT_PAGE_CSS).toContain("#viewer #who { flex: 1; font: 600 15px/20px var(--font); color: var(--fg);");
  expect(EVENT_PAGE_CSS).toContain("#viewer #when { color: var(--muted); font: 500 12px/16px var(--mono);");
  expect(EVENT_PAGE_CSS).toContain("#viewer #position { display: none; color: var(--muted); font: 500 12px/16px var(--mono);");
  expect(EVENT_PAGE_CSS).toContain("border-radius: var(--radius-pill); border: 0; background: transparent; color: var(--fg); font: 600 14px/1 var(--font);");
  expect(EVENT_PAGE_CSS).toContain("#viewer .pill .n { order: 1; font: 500 13px/1 var(--mono); font-variant-numeric: tabular-nums; }");
  expect(EVENT_PAGE_CSS).toContain("@media (hover: hover) { #viewer .pill:hover { background: rgba(255, 255, 255, 0.1); } }");
  expect(EVENT_PAGE_CSS).not.toMatch(/#viewer (#position|\.pill \.label) \{[^}]*uppercase/);
});

it("puts viewer comments in a dark 20px sheet with round avatars, mono times and a pill field with a round Post", () => {
  expect(EVENT_PAGE_CSS).toContain("max-height: 72vh; max-height: 72dvh; padding: 20px 0 env(safe-area-inset-bottom); border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; background: var(--body-raised);");
  expect(EVENT_PAGE_CSS).toContain("@media (max-width: 599px) { #comments-panel::before { content: \"\"; position: absolute; top: var(--space-sm); left: 50%; width: 36px; height: 5px;");
  expect(EVENT_PAGE_CSS).toContain("#comments-panel h2 { margin: 0; font: 600 20px/1.25 var(--font); letter-spacing: -0.01em; }");
  expect(EVENT_PAGE_CSS).toContain("border-left: 1px solid var(--hairline);");
  expect(EVENT_PAGE_CSS).toContain("border-radius: 50%; background: var(--line-dark); border: 1px solid var(--hairline); color: var(--fg); font: 600 13px/1 var(--font); }");
  expect(EVENT_PAGE_CSS).toContain("#comments .by { display: block; font: 600 14px/1.4 var(--font); }");
  expect(EVENT_PAGE_CSS).toContain("color: var(--faint); font: 500 12px/20px var(--mono); }");
  expect(EVENT_PAGE_CSS).toContain("margin: 0; font: 400 15px/1.6 var(--font); }");
  expect(EVENT_PAGE_CSS).toContain("height: 52px; margin: 0; padding: 0 76px 0 18px; border-radius: var(--radius-pill); background: var(--raised); color: var(--fg); border: 1px solid var(--hairline-strong); font: 400 16px/1.25 var(--font); }");
  expect(EVENT_PAGE_CSS).toContain("color: var(--body-black); min-width: 44px; padding: 0 14px; border-radius: var(--radius-pill); font: 600 14px/1 var(--font); position: absolute; right: calc(var(--space-md) + 4px); }");
});

it("leaves room under the page for a selection bar whose buttons take two rows", () => {
  const TWO_ROW_BAR_PX = 139;
  const room = /body\.event\.selecting \{ padding-bottom: calc\((\d+)px \+ env\(safe-area-inset-bottom\)\); \}/.exec(EVENT_PAGE_CSS);
  expect(Number(room?.[1])).toBeGreaterThan(TWO_ROW_BAR_PX);
});

it("hides the tabs' scrollbar and shows messages in browsers that lack the newer rules", () => {
  expect(SHARED_CSS).toContain("#tabs::-webkit-scrollbar { display: none; }");
  expect(SHARED_CSS).toContain("@supports not selector(:popover-open) { #toast { display: none; } #toast.shown { display: flex; align-items: center; } }");
});

it("puts the Show button beside a password field, as tall as the field", () => {
  expect(SHARED_CSS).toContain(".password-field { display: flex; align-items: flex-end;");
  expect(SHARED_CSS).toMatch(/\.password-field button\.show-password, body\.join main form \.password-field button\.show-password \{ flex: none; width: 76px; min-height: 52px;/);
});

it("hides the invitation to create an event on an empty guestbook", () => {
  expect(GUESTBOOK_CSS).toContain("body.guestbook-open:has(#gb-empty:not([hidden])) #create-event { display: none; }");
});
