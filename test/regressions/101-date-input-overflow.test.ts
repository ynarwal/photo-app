import { textWithCss } from "../stylesheet";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("#101 date inputs are reset so iOS Safari keeps them inside the card", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain('input[type="date"] { appearance: none; -webkit-appearance: none; min-width: 0; text-align: left; }');
  expect(page).toContain('input[type="date"]::-webkit-date-and-time-value { text-align: left; margin: 0; }');
});
