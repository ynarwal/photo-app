import { textWithCss } from "../stylesheet";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("#97 an event section right after the top bar has no top border", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain(".appbar + main > section.event { border-top: 0; }");
});
