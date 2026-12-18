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
