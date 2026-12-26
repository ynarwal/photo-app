import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { KIND_PATHS, SAMPLE_KINDS } from "../src/features/demo";

async function landing(): Promise<string> {
  return (await exports.default.fetch("https://example.com/")).text();
}

async function pricingPage(): Promise<string> {
  return (await exports.default.fetch("https://example.com/pricing")).text();
}

function listUnder(page: string, heading: string): string[] {
  const start = page.indexOf(`<h3>${heading}</h3>`);
  expect(start, heading).toBeGreaterThan(0);
  const list = page.slice(start, page.indexOf("</ul>", start));
  return [...list.matchAll(/<li>(.*?)<\/li>/g)].map(([, item = ""]) => item.replace("</b> ", ": ").replace(/<[^>]*>/g, ""));
}

async function pricingLists(): Promise<{ free: string[]; paid: string[] }> {
  const page = await pricingPage();
  return { free: listUnder(page, "Every event, free or paid"), paid: listUnder(page, "Paid events also get") };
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

  it("never says photos are unlimited on any public page, its search description or its link preview", async () => {
    const kindPages = SAMPLE_KINDS.map((kind) => KIND_PATHS[kind]);
    for (const path of ["/", ...kindPages, "/pricing", "/gift", "/organisers", "/feedback", "/privacy", "/terms", "/demo", "/login"]) {
      const response = await exports.default.fetch(`https://example.com${path}`);
      expect(response.status, path).toBe(200);
      expect(await response.text(), path).not.toMatch(/\bno (cap|limit|maximum|(photo|shot|upload) limits?)\b|unlimited|limitless|without (a )?limits?|as many (photos|pictures)/i);
    }
  });

  it("answers the refund question on the pricing page with what the terms promise", async () => {
    const terms = await (await exports.default.fetch("https://example.com/terms")).text();
    expect(terms).toContain("Email us within 14 days of paying and we’ll refund you in full, as long as no more than 10 guests have added photos or notes to the event.");
    expect(terms).toContain("A pack of events can be refunded in full within 14 days of paying, as long as none of its events have been");
    expect(terms).toContain("Until it is used, the person who paid for it can email us at any time for a full refund.");
    const pricing = await (await exports.default.fetch("https://example.com/pricing")).text();
    expect(pricing).toContain(
      "<summary>Can I get a refund?</summary><p>Yes: email us within 14 days of paying for an event and we’ll refund you in full, as long as no more than 10 guests have added photos or notes. A pack is refunded in full within 14 days if none of its events have been used, and an unused gift whenever the person who paid for it asks.</p>",
    );
  });

  it("mentions the 30-day keep for free events and the 90-day keep for paid ones", async () => {
    const page = await landing();
    expect(await pricingPage()).toMatch(/Room for 2,000 photos, kept for 30 days\..*The most room for photos, kept for 90 days\./s);
    const { free, paid } = await pricingLists();
    expect(free).toContain("Kept for at least 30 days");
    expect(paid).toContain("Kept for 90 days: Three times as long as a free event.");
    expect(page).toContain("a paid event after 90 days");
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
    const { free, paid } = await pricingLists();
    const paidFeatures = [
      "Slideshow: Put new photos on a big screen as they arrive.",
      "Short videos: Guests add clips of up to 30 seconds.",
      "Guestbook: Guests leave a note or a voice message.",
      "Private: Add a password, or let in only the people you invite.",
      "You see it first: Approve photos yourself, or have AI check them.",
      "Surprise reveal: Pick when guests see each other’s photos.",
    ];
    for (const feature of paidFeatures) expect(paid).toContain(feature);
    expect(free.join(" ")).not.toMatch(/slideshow|video|clip|guestbook|password|invite|approve|AI|reveal/i);
  });

  it("never says guests need no password, since a paid event can have one", async () => {
    for (const kind of SAMPLE_KINDS) {
      const page = await (await exports.default.fetch(`https://example.com${KIND_PATHS[kind]}`)).text();
      const how = section(page, "how");
      expect(how, kind).not.toMatch(/no password/i);
      expect(how, kind).toContain("Guests need no account.");
    }
  });

  it("says a download is the file the guest added only where it says iPhone photos become JPEGs", async () => {
    for (const kind of SAMPLE_KINDS) {
      const page = await (await exports.default.fetch(`https://example.com${KIND_PATHS[kind]}`)).text();
      const originals = section(page, "originals");
      const isExact = originals.includes("the file they added, or a full-size JPEG for iPhone photos");
      expect(isExact || originals.includes("full size"), kind).toBe(true);
      expect(originals.includes("the file they added") && !isExact, kind).toBe(false);
      expect(answer(page, "Isn’t a group chat enough?"), kind).not.toContain("the file the guest added");
    }
  });

  it("calls paying for more guests an upgrade, as the app does", async () => {
    expect(await pricingPage()).toContain("their photos wait for you until you upgrade.");
    const streetParties = await (await exports.default.fetch(`https://example.com${KIND_PATHS.street}`)).text();
    expect(section(streetParties, "faq")).toContain("New neighbours still join and add photos, which wait for you until you upgrade.");
  });
});
