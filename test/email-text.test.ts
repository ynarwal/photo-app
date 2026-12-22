import { describe, expect, it } from "vitest";
import { emailBody } from "../src/core/email";

describe("email text body", () => {
  it("writes out every link and the code", () => {
    const { text, html } = emailBody({
      preheader: "A short preview",
      paragraphs: ["Hello there."],
      button: { label: "Open", url: "https://example.com/main" },
      code: { intro: "Your code:", digits: "123456", copyUrl: "https://example.com/login/copy#123456" },
      secondary: { intro: "Or download:", label: "Zip", url: "https://example.com/zip" },
      unsubscribeUrl: "https://example.com/unsub",
    });
    expect(text).toContain("Hello there.");
    expect(text).toContain("https://example.com/main");
    expect(text).toContain("Your code: 123456");
    expect(text).toContain("https://example.com/zip");
    expect(text).toContain("https://example.com/unsub");
    expect(text).not.toContain("<");
    expect(html).toContain("https://example.com/main");
  });

  it("puts a hidden, escaped preheader first in the HTML and not in the text", () => {
    const { text, html } = emailBody({
      preheader: "Ann & Bo: 3 photos",
      paragraphs: ["Hello there."],
      button: { label: "Open", url: "https://example.com/main" },
    });
    const body = html.slice(html.indexOf("<body"));
    expect(body).toMatch(/^<body[^>]*><div style="display:none[^"]*">Ann &#38; Bo: 3 photos<\/div>/);
    expect(text).not.toContain("Ann & Bo");
  });
});
