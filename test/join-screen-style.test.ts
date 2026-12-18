import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { EVENT_PAGE_CSS } from "../src/features/event-page/styles";

const TOKEN = "e4".repeat(16);

async function nameScreen(): Promise<string> {
  await env.DB.prepare("INSERT OR IGNORE INTO events (host_email, name, event_date, share_token, created_at, welcome_note) VALUES (?, ?, ?, ?, ?, ?)")
    .bind("join-style@example.com", "Join style", "2027-01-15", TOKEN, Date.now(), "By the roses")
    .run();
  const response = await exports.default.fetch(`https://example.com/e/${TOKEN}/name`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "name=+",
  });
  const html = await response.text();
  expect(html).toContain('<body class="event join">');
  expect(html).toContain("Your name shows next to the photos you add.");
  return html;
}

it("sets the name screen's lead line in 22px 400 Ink and its host note in 15px Ink 2", async () => {
  const html = await nameScreen();
  expect(html).toContain("body.join main > p { margin: 0 0 24px; color: var(--fg); font-size: 22px; font-weight: 400; line-height: 1.32; letter-spacing: -0.012em; text-wrap: balance; }");
  expect(html).toContain("body.join .join-note { width: min(28rem, 100% - 32px); margin: 16px auto 0; color: var(--muted); font-size: 15px; font-weight: 400; line-height: 1.6;");
  expect(html).toContain("body.join main { width: min(28rem, 100% - 32px); max-width: none; margin: 32px auto 0; padding: 0; }");
});

it("makes the Join button a full-width large primary button 12px under the field", async () => {
  const html = await nameScreen();
  expect(html).toContain("body.join main form { display: flex; flex-direction: column; gap: 12px;");
  expect(html).toContain("body.join main form button { order: 2; width: 100%; min-height: 52px; margin: 0; border-radius: var(--radius-button); font-size: 17px; font-weight: 600; background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }");
});

it("shows the privacy line in Ink 3 at full opacity, centred under the button", async () => {
  const html = await nameScreen();
  expect(html).toContain("body.join .join-privacy { order: 3; margin: 0; color: var(--faint); font-size: 12px; font-weight: 400; line-height: 1.45; text-align: center; }");
  expect(html).not.toContain("opacity: 0.7");
});

it("shows a join error as a danger field error under the input", async () => {
  const html = await nameScreen();
  expect(html).toContain("body.join main form > p[role=alert] { order: 1; margin: -4px 0 0; color: var(--danger-text); font-size: 13px;");
  expect(html).toContain("body.join main form:has(> p[role=alert]) input { border-color: var(--danger-text); }");
});

it("puts the name sheet's error under its field in danger and keeps the title in Title type", () => {
  expect(EVENT_PAGE_CSS).toContain("#name-sheet h2 { line-height: 1.2; }");
  expect(EVENT_PAGE_CSS).toContain("#name-sheet #name-error { order: 1; margin: 8px 0 0; font-size: 13px; line-height: 1.45; }");
  expect(EVENT_PAGE_CSS).toContain("#name-form:has(> #name-error:not([hidden])) input { border-color: var(--danger-text); }");
});
