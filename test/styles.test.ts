import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("serves the shared stylesheet on the login page", async () => {
  const page = await (await exports.default.fetch("https://example.com/login")).text();
  expect(page).toContain("<style>");
  expect(page).toContain("min-height: 44px");
  expect(page).toContain("font-size: 16px");
});

it("themes pages with dark and light palettes, pill buttons and an accent focus border", async () => {
  const page = await (await exports.default.fetch("https://example.com/login")).text();
  expect(page).toContain("--accent:");
  expect(page).toContain("prefers-color-scheme: light");
  expect(page).toContain("border-radius: 999px");
  expect(page).toContain("input:focus { outline: none; border-color: var(--accent); }");
});

it("serves the shared stylesheet on the landing page", async () => {
  const page = await (await exports.default.fetch("https://example.com/")).text();
  expect(page).toContain("min-height: 44px");
});
