import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { emailHtml } from "../src/core/email";

const ORIGIN = "https://example.com";

it("titles the information pages in thin Alumni Sans, 40px and 34px on phones", async () => {
  for (const path of ["/privacy", "/terms"]) {
    const page = await (await exports.default.fetch(`${ORIGIN}${path}`)).text();
    expect(page, path).toContain("font: 300 40px/1.04 var(--font-display);");
    expect(page, path).toContain("@media (max-width: 599px) { .info .band h1 { font-size: 34px; } }");
    expect(page, path).toContain(".info .updated + p { font-size: 17px; line-height: 1.5; }");
  }
});

it("gives the not-found page a button with the shared 3px corners", async () => {
  const page = await (await exports.default.fetch(`${ORIGIN}/e/${"0".repeat(32)}`)).text();
  expect(page).toMatch(/\.not-found \.home \{[^}]*border-radius: var\(--radius-button\);/);
});

it("writes emails in ink on white, starting with the event's name under the card's own border, and an ink button", () => {
  const html = emailHtml({
    eventName: "Maya and Tom",
    preheader: "Photos are in",
    paragraphs: ["Your photos are ready."],
    button: { label: "See the photos", url: "https://example.com/e/1" },
    secondary: { intro: "Or", label: "download them", url: "https://example.com/zip" },
  });
  expect(html).toContain('border:1px solid #e4e4e4;border-radius:3px;"><tr><td style="padding:24px 24px 0 24px;');
  expect(html).not.toContain('height="4"');
  expect(html).not.toContain("#1f4fd8");
  expect(html).toMatch(/font-size:22px;line-height:28px;font-weight:600;color:#1b1b1b;">Maya and Tom<\/td>/);
  expect(html).toContain('<td bgcolor="#1b1b1b" style="border-radius:3px;">');
  expect(html).toContain('<a href="https://example.com/zip" style="color:#1b1b1b;text-decoration:underline;">');
  expect(html).not.toContain("uppercase");
  expect(html).not.toContain("Condensed");
});
