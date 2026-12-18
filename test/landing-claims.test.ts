import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

async function landing(): Promise<string> {
  return (await exports.default.fetch("https://example.com/")).text();
}

function section(page: string, name: string): string {
  const start = page.search(new RegExp(`<section class="${name}[ "]`));
  return page.slice(start, page.indexOf("</section>", start));
}

function tile(page: string, title: string): string {
  const start = page.indexOf(`<h3>${title}</h3>`);
  return page.slice(start, page.indexOf("</div>", start));
}

describe("landing claims match pricing", () => {
  it("never says there is nothing to pay or no cap on guests", async () => {
    const page = (await landing()).toLowerCase();
    expect(page).not.toContain("nothing to pay");
    expect(page).not.toContain("no cap on guests");
    expect(page).not.toContain("photos or guests");
    expect(page).toContain("no guest is stopped");
  });

  it("mentions the 90-day keep for free events and the one-year keep for paid ones", async () => {
    const page = await landing();
    expect(page).toContain("A free event is kept for 90 days");
    expect(page).toContain("a paid event after a year");
    expect(page).not.toContain("Events and their photos are deleted after 90 days");
    expect(page).not.toContain("An event is kept for 90 days");
  });

  it("marks the slideshow, guestbook, reveal and host controls as part of paid events", async () => {
    const page = await landing();
    const mark = '<span class="paid-mark">With paid events</span>';
    for (const name of ["screen-show", "guestbook"]) expect(section(page, name)).toContain(mark);
    expect(section(page, "reveal")).toContain('<span class="paid-tag">Paid</span>');
    for (const name of ["how", "originals", "print"]) expect(section(page, name)).not.toContain(mark);
    expect(tile(page, "Approve photos\nbefore they show")).toContain(mark);
    expect(tile(page, "A password,\nor invite-only")).toContain(mark);
    expect(tile(page, "Everything\nin one zip")).not.toContain(mark);
    expect(section(page, "pricing")).toContain("A paid event also gets the slideshow, the guestbook and host controls");
  });
});
