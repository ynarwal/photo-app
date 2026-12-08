import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("serves the shared stylesheet on the login page", async () => {
  const page = await (await exports.default.fetch("https://example.com/login")).text();
  expect(page).toContain("<style>");
  expect(page).toContain("min-height: 44px");
  expect(page).toContain("font-size: 16px");
});

it("serves the shared stylesheet on the landing page", async () => {
  const page = await (await exports.default.fetch("https://example.com/")).text();
  expect(page).toContain("min-height: 44px");
});
