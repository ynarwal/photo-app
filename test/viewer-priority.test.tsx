import { describe, expect, it } from "vitest";
import { Viewer } from "../src/event-viewer";
import viewerClient from "../src/client/viewer.ts?raw";

function imgTag(html: string, id: string) {
  return html.match(new RegExp(`<img[^>]*id="${id}"[^>]*>`))![0];
}

describe("viewer image priority", () => {
  const html = String(<Viewer isHost={false} />);

  it("loads the current photo at high priority", () => {
    const tag = imgTag(html, "full");
    expect(tag).toContain('fetchpriority="high"');
    expect(tag).toContain('decoding="async"');
  });

  it("fetches the centre photo at high priority, since the loader image does the fetching", () => {
    const body = viewerClient.match(/function swapFullWhenDecoded[\s\S]*?\n}\n/)![0];
    expect(body).toMatch(/loader\.fetchPriority = "high";\s*loader\.src = /);
  });

  it("loads the neighbours at low priority", () => {
    for (const id of ["prev-img", "next-img"]) {
      const tag = imgTag(html, id);
      expect(tag).toContain('fetchpriority="low"');
      expect(tag).toContain('decoding="async"');
    }
  });
});
