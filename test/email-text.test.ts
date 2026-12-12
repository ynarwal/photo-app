import { describe, expect, it } from "vitest";
import { emailBody } from "../src/email";

describe("email text body", () => {
  it("writes out every link and the code", () => {
    const { text, html } = emailBody({
      paragraphs: ["Hello there."],
      button: { label: "Open", url: "https://example.com/main" },
      code: { intro: "Your code:", digits: "123456" },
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
});
