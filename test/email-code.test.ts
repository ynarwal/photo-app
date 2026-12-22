import { expect, it } from "vitest";
import { emailBody } from "../src/core/email";

const { html, text } = emailBody({
  preheader: "p",
  paragraphs: ["Type this code."],
  button: { label: "Sign in", url: "https://x.test/login/verify" },
  code: { intro: "Your code:", digits: "012345" },
});

it("puts the code before the text and the button", () => {
  expect(html.indexOf(">012345</td>")).toBeGreaterThan(-1);
  expect(html.indexOf(">012345</td>")).toBeLessThan(html.indexOf("Type this code."));
  expect(html.indexOf("Type this code.")).toBeLessThan(html.indexOf(">Sign in</a>"));
  expect(text).toMatch(/^Your code: 012345\n/);
});

it("selects the whole code at one tap, and has no link but the button", () => {
  expect(html).toMatch(/user-select:all;">012345<\/td>/);
  expect(html.match(/href="[^"]*"/g)).toEqual(['href="https://x.test/login/verify"']);
});
