import { describe, expect, it } from "vitest";
import { EVENT_PAGE_CSS } from "../src/features/event-page/styles";
import { Viewer } from "../src/features/event-page/viewer";

const actionsOf = (isHost: boolean) => {
  const html = String(Viewer({ isHost, reactions: { likes: true, comments: true } }));
  return html.match(/<(button|a)[^>]*class="pill[^"]*"[\s\S]*?<\/\1>/g)!;
};

describe("the photo viewer on phones", () => {
  it.each([
    { isHost: false, count: 6 },
    { isHost: true, count: 8 },
  ])("gives every button a written label when host is $isHost", ({ isHost, count }) => {
    const actions = actionsOf(isHost);
    expect(actions).toHaveLength(count);
    for (const action of actions) expect(action).toMatch(/class="(phone-)?label"[^>]*>[^<]+</);
  });

  it("keeps the same space above and below the photo, so it stays in the stage's centre", () => {
    expect(EVENT_PAGE_CSS).toContain("--photo-inset: max(var(--caption-height), var(--actions-height)); }");
    expect(EVENT_PAGE_CSS).toContain("#viewer #stage { padding-block: var(--photo-inset); }");
  });

  it("keeps the photo between the name and the buttons on a phone on its side", () => {
    expect(EVENT_PAGE_CSS).toContain("#viewer #stage { margin-inline: 144px; }");
  });

  it("puts a solid ground behind the name and buttons while a zoomed photo lies under them", () => {
    expect(EVENT_PAGE_CSS).toContain("#viewer-bar, #viewer .who-box { background: var(--photo-ground); }");
    expect(EVENT_PAGE_CSS).toContain("#stage:not(.zoomed) ~ #viewer-bar, #stage:not(.zoomed) ~ #viewer-bar .who-box { background: none; }");
  });

  it("comes after the viewer's shared rules, so it wins over them", () => {
    expect(EVENT_PAGE_CSS.indexOf("#viewer .actions .pill, #viewer #comments-btn {")).toBeGreaterThan(EVENT_PAGE_CSS.lastIndexOf("#viewer .pill {"));
  });
});
