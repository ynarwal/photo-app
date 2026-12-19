import { describe, expect, it } from "vitest";
import { Viewer } from "../src/features/event-page/viewer";
import viewerClient from "../src/features/event-page/client/viewer.ts?raw";

function imgTag(html: string, id: string) {
  return html.match(new RegExp(`<img[^>]*id="${id}"[^>]*>`))![0];
}

describe("viewer image priority", () => {
  const html = String(<Viewer isHost={false} reactions={{ likes: true, comments: true }} />);

  it("loads the current photo at high priority", () => {
    const tag = imgTag(html, "full");
    expect(tag).toContain('fetchpriority="high"');
    expect(tag).toContain('decoding="async"');
  });

  it("fetches the centre photo at the priority the plan gives it, setting it before the source", () => {
    const body = viewerClient.match(/function fetchImage[\s\S]*?\n}\n/)![0];
    expect(body).toMatch(/img\.fetchPriority = fetch\.priority;\s*img\.src = /);
    expect(viewerClient).toMatch(/function swapFullWhenDecoded[\s\S]*?const loader = fetchImage\(fetch\);/);
  });

  it("loads the neighbours at low priority", () => {
    for (const id of ["prev-img", "next-img"]) {
      const tag = imgTag(html, id);
      expect(tag).toContain('fetchpriority="low"');
      expect(tag).toContain('decoding="async"');
    }
  });
});
