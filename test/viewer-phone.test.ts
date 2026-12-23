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
    { isHost: true, count: 9 },
  ])("names every button for a screen reader, since phones show only icons, when host is $isHost", ({ isHost, count }) => {
    const actions = actionsOf(isHost);
    expect(actions).toHaveLength(count);
    for (const action of actions) {
      expect(action).toMatch(/^<[^>]+aria-label="[^"]+"/);
      expect(action).toContain("<svg");
    }
  });

  it("shows words beside the icons only on a computer, not on a phone held sideways", () => {
    expect(EVENT_PAGE_CSS).toContain("#viewer .pill .label { display: none;");
    const computer = EVENT_PAGE_CSS.slice(EVENT_PAGE_CSS.indexOf("@media (min-width: 900px) and (min-height: 500px)"));
    expect(computer.indexOf("#viewer .pill .label { display: inline;")).toBeLessThan(computer.indexOf("\n}"));
    expect(EVENT_PAGE_CSS.match(/\.label \{ display: (inline|block)/g)).toHaveLength(1);
  });

  it("asks before a guest reports, and offers a host no report", () => {
    const pageFor = (isHost: boolean) => String(Viewer({ isHost, reactions: { likes: true, comments: true } }));
    const sheet = pageFor(false).match(/<dialog id="report-sheet"[\s\S]*?<\/dialog>/)![0];
    expect(sheet).toContain("The host will be told and can take a look.");
    expect(sheet).toMatch(/id="report-error"[^>]* role="alert" hidden/);
    expect(sheet.match(/<button/g)).toHaveLength(2);
    expect(pageFor(true)).not.toContain('id="report');
  });

  it("puts four of the host's actions behind More, and leaves a guest's row alone", () => {
    const pageFor = (isHost: boolean) => String(Viewer({ isHost, reactions: { likes: true, comments: true } }));
    const choices = [...pageFor(true).matchAll(/data-action="([^"]+)"/g)].map((match) => match[1]);
    expect(choices).toEqual(["use-as-cover", "add-to-album", "copy-link", "delete"]);
    for (const id of choices) expect(pageFor(true)).toContain(`id="${id}"`);
    expect(pageFor(false)).not.toContain('id="more-btn"');
    expect(pageFor(false)).not.toContain('id="more-sheet"');
  });

  it("gives a host's photo the same room as a guest's", () => {
    expect(EVENT_PAGE_CSS.match(/--actions-height: /g)).toHaveLength(1);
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

  it("takes the name and buttons away only over a zoomed photo", () => {
    expect(EVENT_PAGE_CSS).toContain("#stage.zoomed ~ #viewer-bar.away { opacity: 0; visibility: hidden;");
    expect(EVENT_PAGE_CSS.match(/#viewer-bar\.away/g)).toHaveLength(1);
    expect(EVENT_PAGE_CSS).not.toContain("#viewer-bar.away .actions { opacity: 0; }");
  });

  it("comes after the viewer's shared rules, so it wins over them", () => {
    expect(EVENT_PAGE_CSS.indexOf("#viewer .actions .pill, #viewer #comments-btn {")).toBeGreaterThan(EVENT_PAGE_CSS.lastIndexOf("#viewer .pill {"));
  });
});
