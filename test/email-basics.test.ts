import { describe, expect, it } from "vitest";
import { emailHtml } from "../src/core/email";

function render(eventName: string, thumbUrls: string[]): string {
  return emailHtml({ preheader: "p", eventName, paragraphs: ["Hello"], button: { label: "Go", url: "https://x.test/go" }, thumbUrls });
}

describe("email basics", () => {
  it("says it is English and light only", () => {
    const html = render("Party", []);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<meta name="color-scheme" content="light">');
    expect(html).toContain('<meta name="supported-color-schemes" content="light">');
  });

  it("gives each thumbnail alt text naming the event, escaped", () => {
    const html = render('Ann & "Bo"', ["https://x.test/1/thumb", "https://x.test/2/thumb"]);
    const images = html.match(/<img [^>]*>/g) ?? [];
    expect(images).toHaveLength(2);
    for (const image of images) expect(image).toContain('alt="Photo from Ann &#38; &#34;Bo&#34;"');
  });
});
