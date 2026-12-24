import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { BAR_CSS } from "../src/features/event-page/bar-styles";
import { EVENT_PAGE_CSS } from "../src/features/event-page/styles";

const TOKEN = "5b".repeat(16);

it("puts Delete between Share and Download, so the main action is last", async () => {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('select-bar@example.com', 'Select bar', '2027-01-15', ?, ?)")
    .bind(TOKEN, Date.now())
    .run();
  const page = await (await exports.default.fetch(`https://example.com/e/${TOKEN}`)).text();
  const bar = page.slice(page.indexOf('id="selectbar"'), page.indexOf('id="bulk-delete-sheet"'));
  const ids = [...bar.matchAll(/<button[^>]* id="([^"]+)"/g)].map((match) => match[1]);
  expect(ids).toEqual(["select-cancel", "select-all", "selected-share", "selected-delete", "selected-download"]);
});

it("keeps the photo actions together on a second row on phones", () => {
  const phoneRules = BAR_CSS.slice(BAR_CSS.indexOf("@media (max-width: 599px) {\n  #selectbar"));
  expect(phoneRules).toContain('#selectbar::after { content: ""; order: 4; flex-basis: 100%; }');
  expect(phoneRules).toContain("#selectbar :is(#selected-share, #selected-delete, #selected-download) { order: 5; flex: 1 1 auto; padding-inline: 12px; }");
});

it("keeps the filter sheet's title and Close at the top while a long guest list scrolls", () => {
  expect(EVENT_PAGE_CSS).toContain("#filter-sheet .sheet-header { position: sticky; top: calc(-1 * var(--space-lg)); z-index: 1;");
});
