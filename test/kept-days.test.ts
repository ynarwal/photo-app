import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { canExtend, keptUntilSql, type Plan } from "../src/core/event";
import { hashToken } from "../src/core/host-session";
import { runExpiry } from "../src/index";

const ORIGIN = "https://example.com";
const HOST = "kept-days@example.com";
const SESSION = "kept-days-session";
const DAY = 24 * 60 * 60 * 1000;

afterEach(() => vi.restoreAllMocks());

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken(SESSION), HOST, Date.now() + DAY).run();
});

const dayFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const daysAfter = (date: string, days: number) => Date.parse(date) + days * DAY;

const post = (path: string, fields: Record<string, string> = {}) =>
  exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", headers: { cookie: `session=${SESSION}` }, body: new URLSearchParams(fields), redirect: "manual" });

const read = async (path: string) => (await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie: `session=${SESSION}` } })).text();

type Dated = { plan: Plan; created: number; date: string; endDate?: string; expires: number | null };

async function insertEvent({ plan, created, date, endDate, expires }: Dated, extended = 0): Promise<number> {
  const id = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, end_date, share_token, created_at, expires_at, plan, extended) VALUES (?, 'Party', ?, ?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(HOST, date, endDate ?? null, crypto.randomUUID().replace(/-/g, ""), created, expires, plan, extended)
    .first<number>("id");
  return id!;
}

type Stored = { created_at: number; expires_at: number; extended: number; warned_60_at: number | null; warned_80_at: number | null };
const stored = async (id: number) => (await env.DB.prepare("SELECT created_at, expires_at, extended, warned_60_at, warned_80_at FROM events WHERE id = ?").bind(id).first<Stored>())!;

async function usePrepaidEvent(id: number, tier = "guests_25"): Promise<void> {
  await env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES (?, 1, ?, ?, 0)").bind(crypto.randomUUID(), HOST, tier).run();
  const response = await post(`/host/events/${id}/use-prepaid`, { tier });
  expect(response.headers.get("location")).toContain("checkout=prepaid");
}

describe("when an event should expire", () => {
  const CREATED = Date.parse("2026-03-10T15:00:00Z");
  const keptUntil = ({ plan, created, date, endDate, expires }: Dated) =>
    env.DB.prepare(`SELECT ${keptUntilSql("plan")} AS kept_until FROM (SELECT ? AS plan, ? AS created_at, ? AS event_date, ? AS end_date, ? AS expires_at)`)
      .bind(plan, created, date, endDate ?? null, expires)
      .first<number>("kept_until");

  it.each<[string, Omit<Dated, "created" | "expires">, number]>([
    ["a free event 30 days after its date", { plan: "free", date: "2026-06-01" }, daysAfter("2026-06-01", 30)],
    ["a paid event 90 days after its date", { plan: "guests_25", date: "2026-06-01" }, daysAfter("2026-06-01", 90)],
    ["the biggest paid event 90 days after its date", { plan: "guests_500", date: "2026-06-01" }, daysAfter("2026-06-01", 90)],
    ["an event from before pricing 30 days after its date", { plan: "before_pricing", date: "2026-06-01" }, daysAfter("2026-06-01", 30)],
    ["a free event made after its date 30 days after it was made", { plan: "free", date: "2026-03-01" }, CREATED + 30 * DAY],
    ["a paid event made after its date 90 days after it was made", { plan: "guests_25", date: "2026-03-01" }, CREATED + 90 * DAY],
    ["an event made on the day itself from when it was made", { plan: "free", date: "2026-03-10" }, CREATED + 30 * DAY],
    ["a free event over several days 30 days after the last", { plan: "free", date: "2026-06-01", endDate: "2026-06-08" }, daysAfter("2026-06-08", 30)],
    ["a paid event over several days 90 days after the last", { plan: "guests_25", date: "2026-06-01", endDate: "2026-06-08" }, daysAfter("2026-06-08", 90)],
    ["an event made during its days from its last day", { plan: "free", date: "2026-03-08", endDate: "2026-03-12" }, daysAfter("2026-03-12", 30)],
    ["an event exactly two years ahead by its date", { plan: "free", date: "2028-03-10" }, daysAfter("2028-03-10", 30)],
    ["an event starting two years ahead by its last day", { plan: "free", date: "2028-03-10", endDate: "2028-03-20" }, daysAfter("2028-03-20", 30)],
    ["an event over two years ahead from when it was made", { plan: "guests_25", date: "2028-03-11" }, CREATED + 90 * DAY],
  ])("keeps %s", async (_, event, expected) => {
    expect(await keptUntil({ ...event, created: CREATED, expires: 0 })).toBe(expected);
  });

  it("never brings the expiry forward", async () => {
    const yearAfter = CREATED + 365 * DAY;
    for (const plan of ["free", "guests_25", "before_pricing"] as const) {
      expect(await keptUntil({ plan, created: CREATED, date: "2026-06-01", expires: yearAfter }), plan).toBe(yearAfter);
    }
  });

  it("treats an event with no stored expiry as kept for 90 days after it was made", async () => {
    expect(await keptUntil({ plan: "free", created: CREATED, date: "2026-03-01", expires: null })).toBe(CREATED + 90 * DAY);
  });
});

describe("who can extend", () => {
  it.each<[Plan, number, boolean]>([
    ["guests_25", 0, true],
    ["guests_500", 0, true],
    ["before_pricing", 0, true],
    ["guests_25", 1, false],
    ["free", 0, false],
    ["free", 1, false],
  ])("%s, extended %i times: %s", (plan, extended, expected) => {
    expect(canExtend({ plan, extended })).toBe(expected);
  });
});

describe("keeping an event", () => {
  it("stores 30 days after the last day of a new event", async () => {
    const [date, endDate] = [dayFromNow(20), dayFromNow(23)];
    const response = await post("/host", { name: "Weekend", date, end_date: endDate });
    const id = Number(response.headers.get("location")!.split("/").pop());
    expect((await stored(id)).expires_at).toBe(daysAfter(endDate, 30));
    expect(await env.DB.prepare("SELECT plan, end_date FROM events WHERE id = ?").bind(id).first()).toEqual({ plan: "free", end_date: endDate });
  });

  it("moves a free event to 90 days after its last day when it is paid for, and its warnings with it", async () => {
    const [date, endDate] = [dayFromNow(-20), dayFromNow(-18)];
    const id = await insertEvent({ plan: "free", created: Date.now() - 60 * DAY, date, endDate, expires: daysAfter(endDate, 30) });
    await env.DB.prepare("UPDATE events SET warned_60_at = 1, warned_80_at = 1 WHERE id = ?").bind(id).run();
    await usePrepaidEvent(id);
    expect(await stored(id)).toMatchObject({ expires_at: daysAfter(endDate, 90), warned_60_at: null, warned_80_at: null });
  });

  it("leaves a later expiry, and the warnings already sent, alone when an event is paid for", async () => {
    const created = Date.now() - 80 * DAY;
    const yearAfter = created + 365 * DAY;
    const id = await insertEvent({ plan: "guests_25", created, date: dayFromNow(-79), expires: yearAfter });
    await env.DB.prepare("UPDATE events SET warned_60_at = 1 WHERE id = ?").bind(id).run();
    await usePrepaidEvent(id, "guests_50");
    expect(await stored(id)).toMatchObject({ expires_at: yearAfter, warned_60_at: 1 });

    const madeWithNinetyDays = await insertEvent({ plan: "free", created, date: dayFromNow(-85), expires: created + 90 * DAY });
    await env.DB.prepare("UPDATE events SET warned_60_at = 1, warned_80_at = 1 WHERE id = ?").bind(madeWithNinetyDays).run();
    await usePrepaidEvent(madeWithNinetyDays);
    expect(await stored(madeWithNinetyDays)).toMatchObject({ expires_at: created + 90 * DAY, warned_60_at: 1, warned_80_at: 1 });
  });

  it("counts again from a new last day, by the event's plan", async () => {
    for (const [plan, days] of [["free", 30], ["guests_100", 90], ["before_pricing", 30]] as const) {
      const id = await insertEvent({ plan, created: Date.now(), date: dayFromNow(5), expires: daysAfter(dayFromNow(5), days) });
      const [date, endDate] = [dayFromNow(100), dayFromNow(103)];
      expect((await post(`/host/events/${id}/details`, { name: "Party", date, end_date: endDate })).status).toBe(303);
      expect((await stored(id)).expires_at, plan).toBe(daysAfter(endDate, days));

      await post(`/host/events/${id}/details`, { name: "Party", date, end_date: "" });
      expect((await stored(id)).expires_at, `${plan} back to one day`).toBe(daysAfter(date, days));
    }
  });

  it("keeps the year a host was promised until the date changes, then counts from the new one", async () => {
    const created = Date.now() - 10 * DAY;
    const oldDate = dayFromNow(5);
    const id = await insertEvent({ plan: "guests_25", created, date: oldDate, expires: created + 365 * DAY });
    await post(`/host/events/${id}/details`, { name: "Renamed", date: oldDate });
    expect((await stored(id)).expires_at).toBe(created + 365 * DAY);
    for (const date of [dayFromNow(60), dayFromNow(1)]) {
      await post(`/host/events/${id}/details`, { name: "Party", date });
      expect((await stored(id)).expires_at, date).toBe(daysAfter(date, 90));
    }
  });

  it("leaves every stored expiry alone overnight", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}"));
    const created = Date.now() - 40 * DAY;
    const date = dayFromNow(-41);
    const madeWithNinetyDays = await insertEvent({ plan: "free", created, date, expires: created + 90 * DAY });
    const paidWithAYear = await insertEvent({ plan: "guests_25", created, date, expires: created + 365 * DAY });
    const withoutExpiry = await insertEvent({ plan: "before_pricing", created, date, expires: null });
    await runExpiry(env);
    expect((await stored(madeWithNinetyDays)).expires_at).toBe(created + 90 * DAY);
    expect((await stored(paidWithAYear)).expires_at).toBe(created + 365 * DAY);
    expect((await stored(withoutExpiry)).expires_at).toBeNull();
  });
});

describe("extending an event", () => {
  it("adds 30 days to a paid event, once", async () => {
    const expires = Date.now() + 50 * DAY;
    const id = await insertEvent({ plan: "guests_25", created: Date.now(), date: dayFromNow(1), expires });
    expect((await post(`/host/events/${id}/extend`)).status).toBe(303);
    expect(await stored(id)).toMatchObject({ expires_at: expires + 30 * DAY, extended: 1 });
    expect((await post(`/host/events/${id}/extend`)).status).toBe(409);
    expect((await stored(id)).expires_at).toBe(expires + 30 * DAY);
  });

  it("is refused for a free event, until it is paid for", async () => {
    const expires = Date.now() + 10 * DAY;
    const id = await insertEvent({ plan: "free", created: Date.now() - 20 * DAY, date: dayFromNow(-20), expires });
    const refused = await post(`/host/events/${id}/extend`);
    expect(refused.status).toBe(403);
    expect(await refused.text()).toContain("A free event can’t be extended. Upgrade it first.");
    expect(await stored(id)).toMatchObject({ expires_at: expires, extended: 0 });

    await usePrepaidEvent(id);
    const paidUntil = (await stored(id)).expires_at;
    expect((await post(`/host/events/${id}/extend`)).status).toBe(303);
    expect((await stored(id)).expires_at).toBe(paidUntil + 30 * DAY);
  });
});

describe("what the host is offered", () => {
  const settingsOf = (id: number) => read(`/host/events/${id}/settings`);

  it("points a free host to upgrading wherever a paid host can extend", async () => {
    const expires = Date.now() + 5 * DAY;
    const dated = { created: Date.now() - 25 * DAY, date: dayFromNow(-25), expires };
    const free = await insertEvent({ plan: "free", ...dated });
    expect(await read(`/host/events/${free}`)).toContain('<button type="button" class="extend-soon" data-sheet="upgrade-sheet">Upgrade to keep it longer</button>');
    const freeSettings = await settingsOf(free);
    expect(freeSettings).toMatch(/data-sheet="upgrade-sheet" id="keep-longer">[^]*?Keep photos longer[^]*?A paid event is kept for 90 days after its last day, and you can extend it once\./);
    expect(freeSettings).not.toContain("extend-sheet");
    expect(freeSettings).not.toContain("Extend by");

    const paid = await insertEvent({ plan: "guests_25", ...dated });
    expect(await read(`/host/events/${paid}`)).toContain('<button type="button" class="extend-soon" data-sheet="extend-sheet">Extend by 30 days</button>');
    const paidSettings = await settingsOf(paid);
    expect(paidSettings).toContain('<dialog id="extend-sheet"');
    expect(paidSettings).not.toContain("Keep photos longer");
  });

  it("offers nothing more once an event has been extended", async () => {
    for (const plan of ["free", "guests_25"] as const) {
      const id = await insertEvent({ plan, created: Date.now(), date: dayFromNow(0), expires: Date.now() + 5 * DAY }, 1);
      expect(await read(`/host/events/${id}`), plan).not.toContain('<button type="button" class="extend-soon"');
      const settings = await settingsOf(id);
      expect(settings, plan).not.toContain("Keep photos longer");
      expect(settings, plan).not.toContain('data-sheet="extend-sheet"');
    }
  });

  it("says how soon a new date can bring the expiry, by plan", async () => {
    const dated = { created: Date.now(), date: dayFromNow(1), expires: Date.now() + 100 * DAY };
    for (const [plan, days] of [["free", 30], ["guests_25", 90]] as const) {
      expect(await settingsOf(await insertEvent({ plan, ...dated })), plan).toContain(`It is never brought forward to less than ${days} days from today.`);
    }
  });

  it("says the same on the packs page", async () => {
    expect(await read("/host/packs")).toContain("Each event has every paid feature and is kept for 90 days after its last day.");
  });
});

describe("the warnings before an event expires", () => {
  type Mail = { to: string; subject: string; text: string };

  function catchMails(): Mail[] {
    const mails: Mail[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const mail = JSON.parse(String(init!.body)) as Mail;
      if (mail.to === HOST) mails.push(mail);
      return new Response("{}");
    });
    return mails;
  }

  async function daysWarned(plan: Plan): Promise<number[]> {
    await env.DB.prepare("DELETE FROM events").run();
    const expires = Date.now() + 100 * DAY;
    await insertEvent({ plan, created: Date.now(), date: dayFromNow(1), expires });
    const mails = catchMails();
    const warned: number[] = [];
    for (let left = 40; left > 0; left--) {
      const before = mails.length;
      await runExpiry(env, expires - left * DAY);
      if (mails.length > before) warned.push(left);
    }
    return warned;
  }

  it("go out 7 and 2 days before for a free event or one made before pricing, and 30 and 10 days before for a paid one", async () => {
    expect(await daysWarned("free")).toEqual([7, 2]);
    expect(await daysWarned("guests_25")).toEqual([30, 10]);
    expect(await daysWarned("before_pricing")).toEqual([7, 2]);
  });

  it("offer a free host the upgrade, not an extension", async () => {
    const expires = Date.now() + 100 * DAY;
    const id = await insertEvent({ plan: "free", created: Date.now(), date: dayFromNow(1), expires });
    const mails = catchMails();
    await runExpiry(env, expires - 7 * DAY);
    const mail = mails.find(({ text }) => text.includes(`/host/events/${id}/upgrade`));
    expect(mail?.text).toContain('Your event "Party" expires in 7 days');
    expect(mail?.text).toContain("A free event can’t be extended. A paid one is kept for 90 days after its last day, and you can extend it once by another 30 days.");
    expect(mail?.text).toContain(`Upgrade the event:\nhttp://localhost:8787/host/events/${id}/upgrade`);
    expect(mail?.text).toContain("/download/");
    expect(mail?.text).not.toContain("Extend the event");
  });

  it("tell a free host who extended before this changed to download the photos", async () => {
    const expires = Date.now() + 100 * DAY;
    await insertEvent({ plan: "free", created: Date.now(), date: dayFromNow(1), expires }, 1);
    const mails = catchMails();
    await runExpiry(env, expires - 7 * DAY);
    expect(mails.some(({ text }) => text.includes("You have already extended it"))).toBe(true);
  });
});
