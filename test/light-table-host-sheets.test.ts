import { expect, it } from "vitest";
import { CHALLENGE_SECTION_CSS } from "../src/features/challenges/views";
import { HOST_EVENT_CSS } from "../src/features/host-event-page/styles";
import { INVITES_CSS } from "../src/features/invites/views";
import { LOGO_CSS } from "../src/features/logo/views";
import { MESSAGES_CSS } from "../src/features/messages/views";
import { WRAPPER_CSS } from "../src/features/wrapper/views";
import { SHARED_CSS } from "../src/pages/styles";

it("rings the chosen band colour in ink, so it shows on a light sheet", () => {
  expect(WRAPPER_CSS).toContain('#wrapper-sheet button.pick[aria-pressed="true"] .swatch { outline: 2px solid var(--fg); outline-offset: 2px; }');
  expect(WRAPPER_CSS).not.toContain("--print-white");
});

it("previews the logo on a neutral tray instead of the band colour", () => {
  expect(LOGO_CSS).toContain("background: var(--surface-2); box-shadow: var(--shadow-recess); }");
  expect(LOGO_CSS).not.toContain("--wrapper-cobalt");
});

it("divides the rows inside host sheets with hairlines", () => {
  expect(INVITES_CSS).toContain("border-top: 1px solid var(--hairline); }");
  expect(CHALLENGE_SECTION_CSS).toContain("min-height: 56px; border-top: 1px solid var(--hairline); }");
  expect(MESSAGES_CSS).toContain("#messages-sheet .sheet-header h3 { margin: 0; font: 600 20px/1.25 var(--font); }");
});

it("heads the settings groups in 15px ink and the cards in Label type", () => {
  expect(HOST_EVENT_CSS).toContain(".settings-group:not(#checklist) > .section-label { margin: 0 0 12px; color: var(--fg); font: 600 15px/1.3 var(--font); }");
  expect(SHARED_CSS).toContain(".section-label, dialog.sheet h2.section-label { margin: 0 0 var(--space-sm); color: var(--muted); font: 600 13px/1.25 var(--font);");
});

it("keeps settings and share rows flat, without the key shadow, even while pressed", () => {
  expect(HOST_EVENT_CSS).toMatch(/\n\.settings-group \.setting-row \{[^}]*border-radius: 0; box-shadow: none;/);
  expect(HOST_EVENT_CSS).toMatch(/\n\.sharecard \.action, #qr-sheet \.action, #slideshow-sheet \.action \{[^}]*border-radius: 0; box-shadow: none;/);
  expect(HOST_EVENT_CSS).toContain("body.host :is(.setting-row, .action):active { box-shadow: none; transform: none; }");
});

it("draws radios as 20px rings with an ink dot that springs in only when motion is allowed", () => {
  expect(SHARED_CSS).toMatch(/fieldset\.mode input\[type="radio"\], dialog\.sheet input\[type="radio"\] \{ appearance: none;[^}]*width: 20px; height: 20px;[^}]*border: 1\.5px solid var\(--dim\); border-radius: 50%;/);
  expect(SHARED_CSS).toContain('fieldset.mode input[type="radio"]:checked, dialog.sheet input[type="radio"]:checked { border-color: var(--fg); }');
  expect(SHARED_CSS).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{ fieldset\.mode input\[type="radio"\]::before[^}]*transition: transform/);
  expect(SHARED_CSS).not.toMatch(/input\[type="radio"\] \{[^}]*accent-color/);
});
