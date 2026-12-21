import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

async function landing(): Promise<string> {
  return (await exports.default.fetch("https://example.com/")).text();
}

async function pricingPage(): Promise<string> {
  return (await exports.default.fetch("https://example.com/pricing")).text();
}

function section(page: string, name: string): string {
  const start = page.search(new RegExp(`<section class="${name}[ "]`));
  expect(start, name).toBeGreaterThan(0);
  return page.slice(start, page.indexOf("</section>", start));
}

function choice(page: string, label: string): string {
  const start = page.indexOf(`<span>${label}</span>`);
  expect(start, label).toBeGreaterThan(0);
  return page.slice(start, page.indexOf("</label>", start));
}

function answer(page: string, question: string): string {
  const start = page.indexOf(`<summary>${question}</summary>`);
  expect(start, question).toBeGreaterThan(0);
  return page.slice(start, page.indexOf("</details>", start));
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
    expect(await pricingPage()).toContain("A free event is kept for 90 days");
    expect(page).toContain("a paid event after a year");
    expect(page).not.toContain("Events and their photos are deleted after 90 days");
    expect(page).not.toContain("An event is kept for 90 days");
  });

  it("marks the slideshow, guestbook, reveal and host controls as part of paid events", async () => {
    const page = await landing();
    const mark = '<span class="paid-tag">Paid</span>';
    for (const name of ["screen-show", "guestbook"]) expect(section(page, name)).toContain(mark);
    expect(section(page, "reveal")).toContain(mark);
    for (const name of ["how", "originals", "print"]) expect(section(page, name)).not.toContain(mark);
    expect(answer(page, "Can I approve photos first?")).toContain("Yes, on a paid event: turn on approval and nothing appears until you’ve seen it.");
    for (const label of ["Password", "Invite-only"]) expect(choice(page, label)).toContain(mark);
    expect(answer(page, "Do I get the original files?")).not.toMatch(/paid/i);
    expect(await pricingPage()).toContain("A paid event also gets the slideshow, the guestbook, your colour and logo, and host controls");
  });
});
