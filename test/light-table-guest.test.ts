import { expect, it } from "vitest";
import { exports } from "cloudflare:workers";
import { EVENT_PAGE_CSS } from "../src/features/event-page/styles";
import { SHARED_CSS } from "../src/pages/styles";

it("sinks the tabs in a round track and marks the raised key with a live dot", () => {
  expect(SHARED_CSS).toContain(
    "body.event #toolbar #tabs, body.host .tabs { flex: 0 1 auto; gap: 0; width: fit-content; max-width: 100%; padding: 3px; border-radius: var(--radius-pill); background: var(--surface-2); box-shadow: var(--shadow-recess); }",
  );
  expect(SHARED_CSS).toContain(
    '[aria-pressed="true"]::before, body.host .tabs a[aria-current]::before { content: ""; display: inline-block; flex: none; width: 6px; height: 6px; margin-right: 6px; border-radius: 50%; background: var(--live);',
  );
});

it("shows the days left as a small gold tag with a 44px tap target", () => {
  const tag = EVENT_PAGE_CSS.split("\n").find((line) => line.startsWith("#days-left.soon {"));
  expect(tag).toContain("height: 22px;");
  expect(tag).toContain("padding: 0 7px;");
  expect(tag).toContain("border-radius: var(--radius-button); background: var(--gold); color: var(--on-gold);");
  expect(EVENT_PAGE_CSS).toContain('#days-left.soon::after { content: ""; position: absolute; inset: -11px 0; }');
});

it("keeps the host's bar above the guest header neutral, so the band colour stays a rule", () => {
  const bar = EVENT_PAGE_CSS.split("\n").find((line) => line.startsWith("body.event #admin-bar {"));
  expect(bar).toContain("background: var(--surface-2); color: var(--muted);");
  expect(bar).not.toContain("--wrapper-cobalt");
});

it("ends the sample event with a full-width ink button", async () => {
  const page = await (await exports.default.fetch("https://example.com/demo")).text();
  expect(page).toContain("#demo-end { grid-column: 1 / -1;");
  const button = page.match(/#demo-end a\.button \{[^}]*\}/)![0];
  expect(button).toContain("min-height: 52px; padding: 0 18px; border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg);");
  expect(button).not.toContain("--wrapper-cobalt");
});

const SECONDARY_CIRCLE = "border-radius: var(--radius-pill); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg);";

it("keeps gold to the Add photos button and a plain line along the bar while photos upload", () => {
  const line = EVENT_PAGE_CSS.split("\n").find((rule) => rule.startsWith("body.event #bar::before {"));
  expect(line).toContain("height: 2px; background: var(--gold);");
  expect(line).not.toContain("box-shadow");
  expect(EVENT_PAGE_CSS.split("\n").find((rule) => rule.startsWith("body.event #camera {"))).toContain(SECONDARY_CIRCLE);
});

it("rounds uploading photos by 8px until they settle square in the grid", () => {
  expect(EVENT_PAGE_CSS).toContain("transform: scale(0.82); border-radius: 8px;");
  expect(SHARED_CSS).toContain(".phone #grid figure, body.event #grid figure { min-width: 0; background: var(--line); aspect-ratio: 1;");
  expect(SHARED_CSS).toContain("body.event #roll { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px;");
});

it("gives the desktop name and Download all buttons the 3px secondary look", () => {
  const desktop = EVENT_PAGE_CSS.split("\n").find((rule) => rule.startsWith("  body.event #top .actions > * { flex-direction: row;"));
  expect(desktop).toContain("border-radius: var(--radius-button); background: var(--raised); box-shadow: var(--shadow-key);");
});

it("sets the empty event in Title type and its count of photos per day in 12px mono", () => {
  expect(EVENT_PAGE_CSS).toContain("body.event #empty h2 { margin: 0 0 var(--space-xs); color: var(--fg); font: 600 20px/1.25 var(--font); letter-spacing: -0.01em; }");
  expect(EVENT_PAGE_CSS).toContain("color: var(--faint); font: 500 12px/16px var(--mono); font-variant-numeric: tabular-nums; }");
});

it("draws the download and filter sheets in ink, not the band colour", () => {
  const download = EVENT_PAGE_CSS.split("\n").find((rule) => rule.startsWith("#download-sheet a.button {"));
  expect(download).toContain("border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg);");
  expect(EVENT_PAGE_CSS).toContain('body.event dialog.sheet input[type="radio"]:checked { border-color: var(--fg); }');
});
