import { textWithCss } from "../stylesheet";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("#118 the comment input flexes and the Post button does not stretch", async () => {
  const page = await textWithCss(await exports.default.fetch("https://example.com/login"));
  expect(page).toContain("#comment-form input { flex: 1; min-width: 0; min-height: 44px;");
  expect(page).toContain("#comment-form button { width: auto; flex: none; min-height: 44px;");
});
