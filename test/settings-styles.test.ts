import { expect, it } from "vitest";
import { HOST_EVENT_CSS } from "../src/features/host-event-page/styles";
import { UPGRADE_CSS } from "../src/features/plans/views";

it("draws each settings group as a Studio panel of rows split by hairlines", () => {
  expect(HOST_EVENT_CSS).toContain(".settings-group { margin: var(--space-xl) 0 0; }");
  expect(HOST_EVENT_CSS).toContain(".settings-group .group { margin: 0; padding: 0; border: 0; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); overflow: hidden; }");
  expect(HOST_EVENT_CSS).toContain("min-height: 56px; margin: 0; padding: 12px 16px; border: 0; border-top: 1px solid var(--hairline);");
  expect(HOST_EVENT_CSS).toContain("body.host .settings-group .group > .setting-row { border-top-color: var(--hairline); }");
  expect(HOST_EVENT_CSS).toContain(".settings-group .setting-row .title { flex: 1; min-width: 0; color: var(--fg); font: 600 15px/1.3 var(--font); }");
  expect(HOST_EVENT_CSS).toContain("color: var(--faint); font: 400 13px/1.5 var(--font); font-variant-numeric: tabular-nums; text-align: right; }");
  expect(HOST_EVENT_CSS).toContain(".settings-group .setting-row .chevron { width: 18px; height: 18px; color: var(--faint); }");
  expect(HOST_EVENT_CSS).toContain(".settings-group .setting-row.paid-only { opacity: 0.5; }");
});

it("starts the stats card and each page's first group right under the page links, beating the group margin", () => {
  expect(HOST_EVENT_CSS).toContain("body.host .card.stats { margin: 0 0 var(--space-md);");
  expect(HOST_EVENT_CSS).toContain("section.event > .settings-group:first-child { margin-top: 0; }");
});

it("draws the checklist as 48px rows with a 20px round tick that fills with ink when done", () => {
  expect(HOST_EVENT_CSS).toContain("min-height: 48px; margin: 0; padding: 0; border-top: 1px solid var(--hairline); box-sizing: border-box; color: var(--fg); font: 600 14px/1.3 var(--font); }");
  expect(HOST_EVENT_CSS).toContain("width: 20px; height: 20px; border: 1.5px solid var(--dim); border-radius: 50%;");
  expect(HOST_EVENT_CSS).toContain(".check-row .tick.done { background: var(--fg); border-color: var(--fg); color: var(--bg); }");
  expect(HOST_EVENT_CSS).toContain(".check-row button.mark { flex: none; justify-content: center; width: 44px; margin: 0 -12px; }");
  expect(HOST_EVENT_CSS).toContain('.check-row[data-done="1"] .title { color: var(--muted); }');
});

it("shows the upgrade price in mono and the welcome note as a Studio input with a mono count", () => {
  expect(UPGRADE_CSS).toContain(".upgrade-card #upgrade .value { color: var(--muted); font: 500 13px/1.3 var(--mono);");
  expect(UPGRADE_CSS).toContain(".upgrade-card .plan-note { margin: 0; color: var(--muted); font: 400 13px/1.5 var(--font); text-wrap: pretty; }");
  expect(HOST_EVENT_CSS).toContain("background: var(--raised); color: var(--fg); border: 1px solid var(--hairline-strong); border-radius: var(--radius-control); }");
  expect(HOST_EVENT_CSS).toContain(".welcome-form .note.char-count { margin: 4px 0 0; text-align: right; color: var(--faint); font: 500 13px/1.5 var(--mono);");
});
