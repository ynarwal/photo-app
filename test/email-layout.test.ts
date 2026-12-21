import { describe, expect, it } from "vitest";
import { emailHtml } from "../src/core/email";

const URLS = ["https://x.test/1/thumb", "https://x.test/2/thumb", "https://x.test/3/thumb", "https://x.test/4/thumb", "https://x.test/5/thumb"];

function render(thumbUrls: string[]): string {
  return emailHtml({ preheader: "p", eventName: "Party", paragraphs: ["Hello"], button: { label: "Go", url: "https://x.test/go" }, thumbUrls });
}

describe("the thumbnail row", () => {
  it("shrinks to the screen: a full-width table of four equal cells", () => {
    const html = render(URLS);
    const row = html.match(/<table[^>]*table-layout:fixed[^>]*>/)?.[0] ?? "";
    expect(row).toContain('width="100%"');
    expect(row).toContain("max-width:526px");
    expect(html.match(/<td width="25%"/g)).toHaveLength(4);
  });

  it("keeps the 130px size for Outlook and lets other mail apps scale the picture down", () => {
    const html = render(URLS);
    const images = html.match(/<img [^>]*>/g) ?? [];
    expect(images).toHaveLength(4);
    for (const image of images) {
      expect(image).toContain('width="130"');
      expect(image).toContain("width:100%;max-width:130px;height:auto");
    }
  });

  it("keeps the 2px gap between pictures", () => {
    const html = render(URLS);
    expect(html.match(/padding-left:2px;/g)).toHaveLength(3);
  });
});
