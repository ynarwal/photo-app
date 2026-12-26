import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "../src/core/host-session";
import { guestTicks } from "../src/features/plans/tiers";

const ORIGIN = "https://example.com";
const HOST = "plan-card@example.com";
const COOKIE = "session=plan-card-session";
const KEPT_UNTIL = Date.UTC(2031, 2, 14, 12);

async function addEvent(plan: string, guests: number, settings: { siteId?: number } = {}): Promise<number> {
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan, site_id) VALUES (?, 'Plan party', '2030-06-01', ?, ?, ?, ?, ?) RETURNING id")
    .bind(HOST, crypto.randomUUID().replace(/-/g, ""), Date.now(), KEPT_UNTIL, plan, settings.siteId ?? null)
    .first<{ id: number }>();
  await env.DB.prepare("WITH RECURSIVE seq(n) AS (SELECT 1 WHERE ?1 > 0 UNION ALL SELECT n + 1 FROM seq WHERE n < ?1) INSERT INTO event_guests (event_id, guest_id, counted_at) SELECT ?2, 'guest-' || n, n FROM seq")
    .bind(guests, event!.id)
    .run();
  return event!.id;
}

type Card = { heading: string; count: string; marks: string | null; note: string; kept: string; button: string | null };

const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

async function sharePage(id: number, search = "", country = "US"): Promise<string> {
  return (await exports.default.fetch(new Request(`${ORIGIN}/host/events/${id}${search}`, { headers: { cookie: COOKIE }, cf: { country } as never }))).text();
}

async function planCard(id: number, search = "", country = "US"): Promise<Card> {
  const [, card] = (await sharePage(id, search, country)).split('<div class="sharecard upgrade-card">');
  if (card === undefined) throw new Error("The Share page has no plan card");
  const part = (pattern: RegExp) => words(pattern.exec(card)?.[1] ?? "");
  const marks = /<div class="ticks" aria-hidden="true">(.*?)<\/div>/s.exec(card)?.[1];
  const button = /<button[^>]*id="upgrade" data-sheet="upgrade-sheet">(.*?)<\/button>/s.exec(card)?.[1];
  return {
    heading: part(/<h2[^>]*>(.*?)<\/h2>/s),
    count: part(/<p class="count">(.*?)<\/p>/s),
    marks: marks === undefined ? null : `${marks.split('<i class="on">').length - 1} of ${marks.split("<i").length - 1}`,
    note: part(/<p class="plan-note"[^>]*>(.*?)<\/p>/s),
    kept: part(/<p class="plan-note kept">(.*?)<\/p>/s),
    button: button === undefined ? null : words(button),
  };
}

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken("plan-card-session"), HOST, Date.now() + 3600_000).run();
});

const KEPT = "Photos are kept until Fri 14 Mar 2031.";
const PAID_NOTE = "Every paid feature is included. There’s nothing more to pay unless you want room for more guests.";

describe("the plan card on the Share page", () => {
  it("names the free plan, counts its guests and offers the upgrade", async () => {
    expect(await planCard(await addEvent("free", 3))).toEqual({
      heading: "Free plan",
      count: "3 of 10 guests",
      marks: "3 of 10",
      note: "Upgrade for more guests, every feature and photos kept for 90 days after the event.",
      kept: KEPT,
      button: "Upgrade From $2.49",
    });
  });

  it.each([
    ["guests_25", "7 of 25 guests", "7 of 25", "Add more guests From $5.00"],
    ["guests_50", "7 of 50 guests", "7 of 50", "Add more guests From $15.50"],
  ])("tells the host of a %s event it is paid for, and what more guests cost", async (plan, count, marks, button) => {
    expect(await planCard(await addEvent(plan, 7))).toEqual({ heading: "Paid plan", count, marks, note: PAID_NOTE, kept: KEPT, button });
  });

  it.each(["guests_100", "guests_250", "guests_500"])("offers nothing more on the biggest plan, sold as %s, and names no limit", async (plan) => {
    const id = await addEvent(plan, 250);
    const note = "Every paid feature is included, and this is the biggest plan.";
    expect(await planCard(id)).toEqual({ heading: "Paid plan", count: "250 guests", marks: null, note, kept: KEPT, button: null });
    expect((await planCard(await addEvent(plan, 1))).count).toBe("1 guest");
    expect(await sharePage(id)).not.toContain('data-sheet="upgrade-sheet"');
  });

  it("shows the biggest plan's limit once an event gets close to it", async () => {
    expect(await planCard(await addEvent("guests_500", 399))).toMatchObject({ count: "399 guests", marks: null });
    expect(await planCard(await addEvent("guests_500", 400))).toMatchObject({ count: "400 of 500 guests", marks: "40 of 50" });
    expect(await sharePage(await addEvent("guests_100", 120))).toContain("Paid · 120 guests");
    expect(await sharePage(await addEvent("guests_500", 1))).toContain("Paid · 1 guest<");
    expect(await sharePage(await addEvent("guests_250", 400))).toContain("Paid · 400 of 500 guests");
  });

  it("prices more guests in the host's currency", async () => {
    expect((await planCard(await addEvent("guests_25", 1), "", "AU")).button).toBe("Add more guests From A$7.50");
  });

  it("starts at no guests", async () => {
    expect(await planCard(await addEvent("guests_25", 0))).toMatchObject({ count: "0 of 25 guests", marks: "0 of 25", note: PAID_NOTE });
  });

  it("says whose photos are held once more guests came than the plan holds", async () => {
    expect(await planCard(await addEvent("free", 12))).toMatchObject({
      count: "12 of 10 guests",
      marks: "10 of 10",
      note: "Photos from guests past the 10th are held for you. Upgrade and everyone sees them.",
      button: "Upgrade From $2.49",
    });
    expect((await planCard(await addEvent("guests_25", 26))).note).toBe("Photos from guests past the 25th are held for you. Add more guests and everyone sees them.");
    expect(await planCard(await addEvent("guests_500", 501))).toMatchObject({ note: "Photos from guests past the 500th are held for you, so only you see them.", button: null });
    expect((await planCard(await addEvent("free", 10))).note, "a full event holds nobody's photos yet").not.toContain("held");
  });

  it("is missing on an event from before pricing, which has no plan to show", async () => {
    const page = await sharePage(await addEvent("before_pricing", 30));
    expect(page).toContain("Share with guests");
    expect(page).not.toContain('class="sharecard upgrade-card"');
    expect(page).not.toContain("Photos are kept until");
  });

  it("thanks a host back from paying in place of the note, and still says how long photos are kept", async () => {
    const id = await addEvent("guests_500", 0);
    const thanks = "Your event now has room for over 50 guests.";
    expect(await planCard(id, "?checkout=done&tier=guests_500")).toMatchObject({ heading: "Paid plan", note: `Thanks, your payment went through. ${thanks}`, kept: KEPT });
    expect((await planCard(id, "?checkout=prepaid")).note).toBe(`You used a prepaid event. ${thanks}`);
    expect((await planCard(id, "?checkout=gift")).note).toBe(`You used your gifted event. Enjoy it! ${thanks}`);
  });

  it("calls the plan free until Stripe confirms the payment", async () => {
    expect(await planCard(await addEvent("free", 0), "?checkout=done&tier=guests_25")).toMatchObject({
      heading: "Free plan",
      note: "Thanks. Stripe is confirming your payment, and your event upgrades as soon as it does.",
    });
  });

  it("shows a company's event like any other", async () => {
    const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Acme', 1) RETURNING id").first<{ id: number }>();
    await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 1)").bind(site!.id, HOST).run();
    expect(await planCard(await addEvent("guests_100", 40, { siteId: site!.id }))).toMatchObject({ heading: "Paid plan", count: "40 guests", marks: null, kept: KEPT });
  });

  it("names its sheet after the button that opens it", async () => {
    const title = async (plan: string) => /<h2 id="upgrade-title">([^<]*)</.exec(await sharePage(await addEvent(plan, 0)))?.[1];
    expect(await title("free")).toBe("Upgrade");
    expect(await title("guests_25")).toBe("Add more guests");
  });
});

describe("the row of marks", () => {
  const filled = (counted: number, limit: number) => guestTicks(counted, limit).filter(Boolean).length;

  it("has a mark for each guest up to 50, and always as many filled as guests", () => {
    for (const limit of [10, 25, 50]) {
      for (let counted = 0; counted <= limit; counted++) expect(filled(counted, limit), `${counted} of ${limit}`).toBe(counted);
      expect(guestTicks(0, limit)).toHaveLength(limit);
    }
  });

  it("shares 50 marks on a bigger plan: the first guest fills one, and the last only fills with the last guest", () => {
    for (const limit of [100, 250, 500]) {
      expect(guestTicks(0, limit)).toHaveLength(50);
      expect([0, 1, limit / 2, limit - 1, limit].map((counted) => filled(counted, limit)), String(limit)).toEqual([0, 1, 25, 49, 50]);
    }
  });

  it("stays full, and no longer, past the limit", () => {
    expect(guestTicks(14, 10)).toEqual(Array(10).fill(true));
    expect(guestTicks(900, 500)).toEqual(Array(50).fill(true));
  });
});
