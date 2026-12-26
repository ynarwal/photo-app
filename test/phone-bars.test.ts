import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { BAR_CSS } from "../src/features/event-page/bar-styles";
import { EVENT_PAGE_CSS } from "../src/features/event-page/styles";
import { SHARED_CSS } from "../src/pages/styles";

const TOKEN = "5b".repeat(16);

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('phone-bars@example.com', 'Phone bars', date('now'), ?, ?)")
    .bind(TOKEN, Date.now())
    .run();
});

async function eventPage(): Promise<string> {
  return (await exports.default.fetch(`https://example.com/e/${TOKEN}`)).text();
}

it("puts Delete between Share and Download, so the main action is last", async () => {
  const page = await eventPage();
  const bar = page.slice(page.indexOf('id="selectbar"'), page.indexOf('id="bulk-delete-sheet"'));
  const ids = [...bar.matchAll(/<button[^>]* id="([^"]+)"/g)].map((match) => match[1]);
  expect(ids).toEqual(["select-cancel", "select-all", "selected-share", "selected-delete", "selected-download"]);
});

it("keeps the photo actions together on a second row on phones", () => {
  const phoneRules = BAR_CSS.slice(BAR_CSS.indexOf("@media (max-width: 599px) {\n  #selectbar"));
  expect(phoneRules).toContain('#selectbar::after { content: ""; order: 4; flex-basis: 100%; }');
  expect(phoneRules).toContain("#selectbar :is(#selected-share, #selected-delete, #selected-download) { order: 5; flex: 1 1 auto; padding-inline: 12px; }");
});

it("keeps the filter sheet's title and Close at the top while a long guest list scrolls", async () => {
  const page = await eventPage();
  const sheet = page.slice(page.indexOf('<dialog id="filter-sheet"'));
  expect(sheet).toMatch(/^<dialog id="filter-sheet" class="sheet" aria-labelledby="filter-title"><div class="sheet-header"><h2 id="filter-title">Filter and sort<\/h2><button type="button" id="filter-close" class="sheet-close" aria-label="Close">/);
  expect(SHARED_CSS).toContain("#filter-sheet .sheet-header { position: sticky; top: calc(-1 * var(--space-lg)); z-index: 1;");
});

it("leaves room above the Download button for where the zip goes, hidden until the page knows it is an iPhone", async () => {
  expect(await eventPage()).toContain('<p class="hint" id="download-zip" hidden></p><a id="download-start"');
});

it("keeps the bottom bar as tall as its round buttons when there is no Add button in it", () => {
  expect(BAR_CSS).toContain("body.event #bar { grid-template-rows: 72px auto; row-gap: 3px;");
});

it("keeps the words for an event that hasn't started clear of the buttons in the bar's corners", () => {
  const words = /#before-start \{ ([^}]*)\}/.exec(BAR_CSS)?.[1];
  expect(words).toContain("grid-column: 1 / -1; grid-row: 1; place-self: center; max-width: min(17rem, calc(100% - 128px));");
});

it("lines the words above the photos up with the tabs before an event starts", () => {
  expect(EVENT_PAGE_CSS).toMatch(/\.event > main > :is\(#toolbar, [^)]*#try-out\) \{ margin-inline: /);
});
