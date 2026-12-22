import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { SHARE_ORIGIN } from "../src/core/html";

it("describes the gift page to search engines and link previews", async () => {
  const page = await (await exports.default.fetch("https://example.com/gift")).text();
  expect(page).toContain("<title>Give an event as a gift: everyone.camera</title>");
  expect(page).toContain(`<link rel="canonical" href="${SHARE_ORIGIN}/gift">`);
  expect(page).toMatch(/<meta name="description" content="Pay for someone’s wedding[^"]+">/);
  expect(page).toContain('<meta property="og:title" content="Give an event as a gift: everyone.camera">');
  expect(page).toContain('<meta property="og:image"');
});
