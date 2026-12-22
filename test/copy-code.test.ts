import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { emailBody } from "../src/core/email";
import { codeInLink } from "../src/features/auth/client/_code-in-link";

const COPY_URL = "https://x.test/login/copy#012345";

function signInEmail() {
  return emailBody({
    preheader: "p",
    paragraphs: ["Type this code."],
    button: { label: "Sign in", url: "https://x.test/login/verify" },
    code: { intro: "Your code:", digits: "012345", copyUrl: COPY_URL },
  });
}

describe("the code in an email", () => {
  it("comes before the text and the button", () => {
    const { html, text } = signInEmail();
    expect(html.indexOf(">012345</td>")).toBeGreaterThan(-1);
    expect(html.indexOf(">012345</td>")).toBeLessThan(html.indexOf("Type this code."));
    expect(html.indexOf("Type this code.")).toBeLessThan(html.indexOf(">Sign in</a>"));
    expect(text).toMatch(/^Your code: 012345\n/);
  });

  it("has a copy icon, with the word Copy, that opens the copy page", () => {
    const { html, text } = signInEmail();
    expect(html).toMatch(/<a href="https:\/\/x\.test\/login\/copy#012345"[^>]*><img src="https:\/\/x\.test\/copy\.png"[^>]*>&nbsp;Copy<\/a>/);
    expect(text).not.toContain("/login/copy");
  });
});

describe("the copy page", () => {
  it("reads only a 6-digit code from the link", () => {
    expect(codeInLink("#012345")).toBe("012345");
    for (const fragment of ["", "#", "#12345", "#1234567", "#12345a", "012345", "#<b>123"]) expect(codeInLink(fragment)).toBeNull();
  });

  it("says when the link has no code, and keeps the button hidden until there is one", async () => {
    const response = await exports.default.fetch("https://example.com/login/copy");
    expect(response.status).toBe(200);
    const page = await response.text();
    expect(page).toContain("There’s no code in this link.");
    expect(page).toContain('<button type="button" id="copy-code" hidden>');
    expect(page).toMatch(/\/assets\/copy-code\.[0-9a-f]+\.js/);
  });
});
