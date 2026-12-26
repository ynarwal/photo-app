import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app, runExpiry } from "../src/index";
import { plans } from "../src/features/plans";
import { signedGuestCookie } from "./guest-cookie";
import { imageBytes, imageOfSize } from "./fake-images";

// Waits for the work the Worker hands to waitUntil, such as the limit emails, before returning the response.
async function fetchAndWait(url: string, init: RequestInit, workerEnv: Env = env): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await app.fetch(new Request(url, init), workerEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

let sent: ReturnType<typeof vi.spyOn<typeof globalThis, "fetch">>;
beforeEach(() => {
  sent = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}"));
});
afterEach(() => vi.restoreAllMocks());

function sentTo(email: string): { subject: string; text: string; html: string }[] {
  return sent.mock.calls.map((call) => JSON.parse(String((call[1] as RequestInit).body))).filter((mail) => mail.to === email);
}

const ORIGIN = "https://example.com";
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
let count = 0;

async function hash(data: string | Uint8Array<ArrayBuffer>) {
  const d = await crypto.subtle.digest("SHA-256", typeof data === "string" ? new TextEncoder().encode(data) : data);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string) {
  const token = `tok-plans-${++count}-${crypto.randomUUID()}`;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function createEvent(email: string) {
  const host = await signIn(email);
  const created = await fetchAndWait(`${ORIGIN}/host`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie: host, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "Plan party", date: "2026-08-01" }),
  });
  expect(created.status).toBe(303);
  const row = await env.DB.prepare("SELECT id, share_token FROM events WHERE host_email = ?").bind(email).first<{ id: number; share_token: string }>();
  return { id: row!.id, token: row!.share_token, host };
}

async function guest(token: string, name: string) {
  return `guest_name=${name}; ${await signedGuestCookie(token, crypto.randomUUID())}`;
}

function upload(token: string, cookie: string, bytes = imageOfSize("image/jpeg", 10 + ++count), workerEnv: Env = env) {
  const body = new FormData();
  body.append("original", new File([bytes], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  return fetchAndWait(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie } }, workerEnv);
}

function postNote(token: string, cookie: string) {
  return fetchAndWait(`${ORIGIN}/e/${token}/guestbook`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ body: "Congratulations!" }),
  });
}

async function planText(id: number, host: string) {
  const body = await (await fetchAndWait(`${ORIGIN}/host/events/${id}`, { headers: { cookie: host } })).text();
  return /<span class="guest-count">([^<]*)<\/span>/.exec(body)![1];
}

describe("event plans", () => {
  it("starts a new event on the free plan with 0 guests", async () => {
    const { id, host } = await createEvent("plans-new@example.com");
    const row = await env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(id).first<{ plan: string }>();
    expect(row!.plan).toBe("free");
    expect(await planText(id, host)).toBe("Free · 0 of 10 guests");
  });

  it("counts each guest who adds photos once, and not guests who only look or the host", async () => {
    const { id, token, host } = await createEvent("plans-count@example.com");
    const ann = await guest(token, "Ann");
    expect((await upload(token, ann)).status).toBe(201);
    expect((await upload(token, ann)).status).toBe(201);
    expect((await upload(token, await guest(token, "Bob"))).status).toBe(201);
    expect((await fetchAndWait(`${ORIGIN}/e/${token}`, { headers: { cookie: await guest(token, "Cat") } })).status).toBe(200);
    expect((await upload(token, host)).status).toBe(201);
    expect(await planText(id, host)).toBe("Free · 2 of 10 guests");
    await env.DB.prepare("UPDATE events SET plan = 'guests_25' WHERE id = ?").bind(id).run();
    expect((await postNote(token, host)).status).toBe(201);
    expect(await planText(id, host)).toBe("Paid · 2 of 25 guests");
  });

  it("counts a guest who gives the cookie the event page handed out only once", async () => {
    const { id, token, host } = await createEvent("plans-cookie@example.com");
    const page = await fetchAndWait(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Dee" } });
    const idCookie = page.headers.getSetCookie().find((set) => set.startsWith(`guest_id_${token}=`))!.split(";")[0]!;
    expect((await upload(token, `guest_name=Dee; ${idCookie}`)).status).toBe(201);
    expect((await upload(token, `guest_name=Dee; ${idCookie}`)).status).toBe(201);
    expect(await planText(id, host)).toBe("Free · 1 of 10 guests");
  });

  it("counts a guest who adds a photo the event already has", async () => {
    const { id, token, host } = await createEvent("plans-known@example.com");
    const bytes = imageBytes("image/jpeg", [1, 2, 3, 4, 5, 6, 7]);
    expect((await upload(token, host, bytes)).status).toBe(201);
    const sha = await hash(bytes);
    const claimed = await fetchAndWait(`${ORIGIN}/e/${token}/photos/known`, {
      method: "POST",
      headers: { cookie: await guest(token, "Eve"),"content-type": "application/json" },
      body: JSON.stringify({ hash: sha }),
    });
    expect(((await claimed.json()) as { known: boolean }).known).toBe(true);
    expect(await planText(id, host)).toBe("Free · 1 of 10 guests");
  });

  it("counts a guest who only leaves a guestbook note or a voice message", async () => {
    const { id, token, host } = await createEvent("plans-guestbook@example.com");
    await env.DB.prepare("UPDATE events SET plan = 'guests_25' WHERE id = ?").bind(id).run();
    const note = await postNote(token, await guest(token, "Fay"));
    expect(note.status).toBe(201);
    expect(note.headers.get("set-cookie") ?? "").not.toContain(`guest_id_${token}=`);
    const voice = await fetchAndWait(`${ORIGIN}/e/${token}/guestbook/voice?duration=5`, {
      method: "POST",
      headers: { cookie: await guest(token, "Gus"),"content-type": "audio/webm" },
      body: WEBM,
    });
    expect(voice.status).toBe(201);
    expect(await planText(id, host)).toBe("Paid · 2 of 25 guests");
  });

  it("shows an event made before pricing with its plain count and no limit", async () => {
    const email = "plans-old@example.com";
    const host = await signIn(email);
    const token = crypto.randomUUID().replace(/-/g, "");
    const row = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, 'Old party', '2026-06-01', ?, ?, ?) RETURNING id, plan",
    )
      .bind(email, token, Date.now(), Date.now() + 86400_000)
      .first<{ id: number; plan: string }>();
    expect(row!.plan).toBe("before_pricing");
    expect((await upload(token, await guest(token, "Hal"))).status).toBe(201);
    expect(await planText(row!.id, host)).toBe("Made before pricing · 1 guest");
  });

  it("holds photos from guests past a free event's 10 guests for the host", async () => {
    const { id, token, host } = await createEvent("plans-held@example.com");
    const firstTen = await Promise.all(Array.from({ length: 10 }, (_, i) => guest(token, `First${i}`)));
    for (const cookie of firstTen) expect((await upload(token, cookie)).status).toBe(201);
    const late = await guest(token, "Late");
    const lateUpload = await upload(token, late);
    expect(lateUpload.status).toBe(201);
    const heldId = ((await lateUpload.json()) as { id: string }).id;
    const early = firstTen[0]!;
    const laterId = ((await (await upload(token, early)).json()) as { id: string }).id;

    const get = (path: string, cookie: string) => fetchAndWait(`${ORIGIN}${path}`, { headers: { cookie } });
    const page = async (cookie: string) => (await get(`/e/${token}`, cookie)).text();
    expect(await page(late)).toContain(heldId);
    expect(await page(early)).not.toContain(heldId);
    expect(await page(firstTen[1]!)).toContain(laterId);
    for (const kind of ["thumb", "display", "original", "comments"]) {
      expect((await get(`/e/${token}/photos/${heldId}/${kind}`, early)).status, kind).toBe(404);
    }
    expect((await get(`/e/${token}/photos/${heldId}/thumb`, late)).status).toBe(200);
    expect((await get(`/e/${token}/photos/${heldId}/thumb`, host)).status).toBe(200);
    const zip = await (await get(`/e/${token}/photos.zip`, early)).arrayBuffer();
    expect(new TextDecoder("latin1").decode(zip)).not.toContain(heldId.slice(0, 8));
    expect(new TextDecoder("latin1").decode(zip)).toContain(laterId.slice(0, 8));
    expect(await (await get(`/e/${token}/slideshow/photos`, early)).text()).not.toContain(heldId);
    expect(await (await get(`/e/${token}/slideshow/photos`, host)).text()).not.toContain(heldId);

    const hostPage = await (await get(`/host/events/${id}`, host)).text();
    expect(hostPage).toContain("Held for you (1)");
    expect(hostPage).toContain(`/e/${token}/photos/${heldId}/thumb`);
    expect(hostPage).toContain(`<strong class="held-stamp">Held</strong>`);
  });

  it("never holds photos on an event made before pricing", async () => {
    const token = crypto.randomUUID().replace(/-/g, "");
    await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('plans-old-held@example.com', 'Old party', '2026-06-01', ?, ?, ?)",
    )
      .bind(token, Date.now(), Date.now() + 86400_000)
      .run();
    const guests = await Promise.all(Array.from({ length: 11 }, (_, i) => guest(token, `Old${i}`)));
    const ids: string[] = [];
    for (const cookie of guests) ids.push(((await (await upload(token, cookie)).json()) as { id: string }).id);
    const page = await (await fetchAndWait(`${ORIGIN}/e/${token}`, { headers: { cookie: guests[0]! } })).text();
    for (const photoId of ids) expect(page).toContain(photoId);
  });

  it("emails the host once when a free event reaches 8 guests and once when it passes 10", async () => {
    const email = "plans-emails@example.com";
    const { id, token } = await createEvent(email);
    const guests = await Promise.all(Array.from({ length: 12 }, (_, i) => guest(token, `Mail${i}`)));
    for (const cookie of guests.slice(0, 7)) expect((await upload(token, cookie)).status).toBe(201);
    expect(sentTo(email)).toHaveLength(0);

    expect((await upload(token, guests[7]!)).status).toBe(201);
    expect(sentTo(email)).toHaveLength(1);
    const near = sentTo(email)[0]!;
    expect(near.subject).toBe("Close to the free limit: Plan party");
    expect(near.text).toContain("A free event includes 10 guests.");
    expect(near.text).toContain(`http://localhost:8787/host/events/${id}`);
    expect(near.text).toContain(`http://localhost:8787/host/events/${id}/upgrade`);
    expect(near.html).toContain(`href="http://localhost:8787/host/events/${id}/upgrade"`);
    expect(near.text).toContain("everyone sees every photo, and the event is kept for 90 days after its last day");

    expect((await upload(token, guests[0]!)).status).toBe(201);
    expect((await upload(token, guests[7]!)).status).toBe(201);
    for (const cookie of guests.slice(8, 10)) expect((await upload(token, cookie)).status).toBe(201);
    expect(sentTo(email)).toHaveLength(1);

    expect((await upload(token, guests[10]!)).status).toBe(201);
    expect(sentTo(email)).toHaveLength(2);
    const past = sentTo(email)[1]!;
    expect(past.subject).toBe("Photos held for you: Plan party");
    expect(past.text).toContain("only you can see them");
    expect(past.text).toContain("added photos or notes to");
    expect(past.text).not.toContain("'");
    expect(past.text).toContain(`http://localhost:8787/host/events/${id}`);
    expect(past.text).toContain(`http://localhost:8787/host/events/${id}/upgrade`);
    expect(past.html).toContain(`href="http://localhost:8787/host/events/${id}/upgrade"`);
    expect(past.text).toContain("everyone sees every photo, and the event is kept for 90 days after its last day");

    expect((await upload(token, guests[10]!)).status).toBe(201);
    expect((await upload(token, guests[11]!)).status).toBe(201);
    expect(sentTo(email)).toHaveLength(2);
  });

  it("emails the host of a paid event once each time it passes its tier's limit", async () => {
    const email = "plans-tier-emails@example.com";
    const { id, token, host } = await createEvent(email);
    await env.DB.prepare("UPDATE events SET plan = 'guests_25' WHERE id = ?").bind(id).run();
    const addGuests = (from: number, to: number) =>
      env.DB.batch(
        Array.from({ length: to - from }, (_, i) =>
          env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, `seeded-${from + i}`, Date.now()),
        ),
      );
    await addGuests(0, 24);
    expect((await upload(token, await guest(token,"Tier25"))).status).toBe(201);
    expect((await upload(token, host)).status).toBe(201);
    expect(sentTo(email)).toHaveLength(0);

    expect((await postNote(token, await guest(token,"Tier26"))).status).toBe(201);
    expect(sentTo(email)).toHaveLength(1);
    const mail = sentTo(email)[0]!;
    expect(mail.subject).toBe("Photos held for you: Plan party");
    expect(mail.text).toContain("Your plan includes 25 guests.");
    expect(mail.text).toContain("Nobody was turned away.");
    expect(mail.text).toContain("Other guests can’t see them yet.");
    expect(mail.text).toContain("You pay only the difference");
    expect(mail.html).toContain(`href="http://localhost:8787/host/events/${id}/upgrade"`);

    expect((await upload(token, await guest(token,"Tier27"))).status).toBe(201);
    expect(sentTo(email)).toHaveLength(1);

    await env.DB.prepare("UPDATE events SET plan = 'guests_50' WHERE id = ?").bind(id).run();
    await addGuests(27, 50);
    expect((await upload(token, await guest(token,"Tier51"))).status).toBe(201);
    expect(sentTo(email)).toHaveLength(2);
    expect(sentTo(email)[1]!.text).toContain("Your plan includes 50 guests.");
    expect((await upload(token, await guest(token,"Tier52"))).status).toBe(201);
    expect(sentTo(email)).toHaveLength(2);
  });

  it.each(["guests_100", "guests_250", "guests_500"])("shows everyone the photos of guests past 500 on the biggest size, sold as %s, and emails nobody", async (plan) => {
    const email = `plans-biggest-${plan}@example.com`;
    const { id, token } = await createEvent(email);
    await env.DB.prepare("UPDATE events SET plan = ? WHERE id = ?").bind(plan, id).run();
    await env.DB.batch(
      Array.from({ length: 500 }, (_, i) => env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, `big-${i}`, Date.now())),
    );
    const late = await upload(token, await guest(token, "Late"));
    expect(late.status).toBe(201);
    const lateId = ((await late.json()) as { id: string }).id;
    expect((await postNote(token, await guest(token, "Later"))).status).toBe(201);

    const page = await (await fetchAndWait(`${ORIGIN}/e/${token}`, { headers: { cookie: await guest(token, "Other") } })).text();
    expect(page).toContain(lateId);
    const row = await env.DB.prepare("SELECT held FROM photos WHERE id = ?").bind(lateId).first<{ held: number }>();
    expect(row!.held).toBe(0);
    expect(sentTo(email)).toHaveLength(0);
  });

  it("shows the photos held on the biggest size from before it stopped holding them, in the nightly job", async () => {
    const big = await createEvent("plans-biggest-nightly@example.com");
    const small = await createEvent("plans-small-nightly@example.com");
    await env.DB.prepare("UPDATE events SET plan = 'guests_250' WHERE id = ?").bind(big.id).run();
    await env.DB.prepare("UPDATE events SET plan = 'guests_50' WHERE id = ?").bind(small.id).run();
    const heldPhoto = async (eventId: number) => {
      const photoId = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id, held) VALUES (?, ?, 'G', 'image/jpeg', ?, 'late', 1)")
        .bind(photoId, eventId, Date.now())
        .run();
      return photoId;
    };
    const [onBig, onSmall] = [await heldPhoto(big.id), await heldPhoto(small.id)];
    await plans.scheduled!(env);
    const rowOf = (photoId: string) => env.DB.prepare("SELECT held, shared_at FROM photos WHERE id = ?").bind(photoId).first<{ held: number; shared_at: number | null }>();
    expect(await rowOf(onBig)).toMatchObject({ held: 0, shared_at: expect.any(Number) });
    expect(await rowOf(onSmall)).toMatchObject({ held: 1, shared_at: null });
  });

  it("sends the paid tier email only once when two guests pass the limit together", async () => {
    const email = "plans-tier-race@example.com";
    const { id, token } = await createEvent(email);
    await env.DB.prepare("UPDATE events SET plan = 'guests_25' WHERE id = ?").bind(id).run();
    await env.DB.batch(
      Array.from({ length: 25 }, (_, i) =>
        env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, `race-${i}`, Date.now()),
      ),
    );
    const [raceA, raceB] = [await guest(token, "RaceA"), await guest(token, "RaceB")];
    const results = await Promise.all([upload(token, raceA), upload(token, raceB)]);
    for (const result of results) expect(result.status).toBe(201);
    expect(sentTo(email)).toHaveLength(1);
  });

  it("emails the host at the limits when told a guest contributed", async () => {
    const email = "plans-reacts@example.com";
    const { id } = await createEvent(email);
    await env.DB.batch(
      Array.from({ length: 8 }, (_, i) =>
        env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, `reacts-${i}`, Date.now()),
      ),
    );
    await plans.on?.guestContributed?.(env, { eventId: id });
    expect(sentTo(email).map((mail) => mail.subject)).toEqual(["Close to the free limit: Plan party"]);
  });

  it("emails the host when the 8th guest adds a photo the event already has", async () => {
    const email = "plans-known-email@example.com";
    const { id, token, host } = await createEvent(email);
    const bytes = imageBytes("image/jpeg", [7, 6, 5, 4, 3, 2, 1]);
    expect((await upload(token, host, bytes)).status).toBe(201);
    await env.DB.batch(
      Array.from({ length: 7 }, (_, i) =>
        env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, `known-${i}`, Date.now()),
      ),
    );
    const claimed = await fetchAndWait(`${ORIGIN}/e/${token}/photos/known`, {
      method: "POST",
      headers: { cookie: await guest(token, "Kit"),"content-type": "application/json" },
      body: JSON.stringify({ hash: await hash(bytes) }),
    });
    expect(((await claimed.json()) as { known: boolean }).known).toBe(true);
    expect(sentTo(email).map((mail) => mail.subject)).toEqual(["Close to the free limit: Plan party"]);
  });

  it("never emails the host of an event made before pricing about the limit", async () => {
    const email = "plans-old-emails@example.com";
    const token = crypto.randomUUID().replace(/-/g, "");
    await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, 'Old party', '2026-06-01', ?, ?, ?)",
    )
      .bind(email, token, Date.now(), Date.now() + 86400_000)
      .run();
    for (let i = 0; i < 12; i++) expect((await upload(token, await guest(token,`OldMail${i}`))).status).toBe(201);
    expect(sentTo(email)).toHaveLength(0);
  });

  it("keeps the guest's upload when the limit email fails to send", async () => {
    sent.mockRejectedValue(new Error("offline"));
    const { token } = await createEvent("plans-email-fails@example.com");
    for (let i = 0; i < 8; i++) expect((await upload(token, await guest(token,`Fail${i}`))).status).toBe(201);
  });

  it("keeps the guest's upload when claiming the limit email throws", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { id, token } = await createEvent("plans-claim-throws@example.com");
    const claimsFail = new Proxy(env.DB, {
      get(target, property) {
        const prepare = (sql: string) => {
          if (sql.includes("limit_emailed")) throw new Error("claim failed");
          return target.prepare(sql);
        };
        if (property === "prepare") return prepare;
        const value = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    expect((await upload(token, await guest(token,"Throws"), undefined, { ...env, DB: claimsFail })).status).toBe(201);
    const photos = await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(id).first<{ n: number }>();
    expect(photos!.n).toBe(1);
    expect(log).toHaveBeenCalledWith("limit emails failed: claim failed");
  });

  it("sends the near-limit email on the next contribution when the first send fails", async () => {
    const email = "plans-near-retry@example.com";
    const { id, token } = await createEvent(email);
    await env.DB.batch(Array.from({ length: 7 }, (_, i) => env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, `near-${i}`, Date.now())));
    sent.mockResolvedValueOnce(new Response("down", { status: 500 }));
    await upload(token, await guest(token,"Eighth"));
    await upload(token, await guest(token,"Ninth"));
    await upload(token, await guest(token,"Tenth"));
    expect(sentTo(email).map((mail) => mail.subject)).toEqual(["Close to the free limit: Plan party", "Close to the free limit: Plan party"]);
  });

  it("sends the past-limit email on the next contribution when the first send fails", async () => {
    const email = "plans-past-retry@example.com";
    const { id, token } = await createEvent(email);
    await env.DB.batch(
      Array.from({ length: 10 }, (_, i) =>
        env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, `retry-${i}`, Date.now()),
      ),
    );
    await env.DB.prepare("UPDATE events SET near_limit_emailed_at = ? WHERE id = ?").bind(Date.now(), id).run();
    sent.mockResolvedValueOnce(new Response("down", { status: 500 }));
    expect((await upload(token, await guest(token,"Eleventh"))).status).toBe(201);
    const claimed = await env.DB.prepare("SELECT past_limit_emailed_at FROM events WHERE id = ?").bind(id).first<{ past_limit_emailed_at: number | null }>();
    expect(claimed!.past_limit_emailed_at).toBeNull();

    expect((await upload(token, await guest(token,"Twelfth"))).status).toBe(201);
    expect(sentTo(email).map((mail) => mail.subject)).toEqual([
      "Photos held for you: Plan party",
      "Photos held for you: Plan party",
    ]);
    expect((await upload(token, await guest(token,"Thirteenth"))).status).toBe(201);
    expect(sentTo(email)).toHaveLength(2);
  });

  it("sends the paid tier email on the next contribution when the first send fails", async () => {
    const email = "plans-tier-retry@example.com";
    const { id, token } = await createEvent(email);
    await env.DB.prepare("UPDATE events SET plan = 'guests_25' WHERE id = ?").bind(id).run();
    await env.DB.batch(
      Array.from({ length: 25 }, (_, i) =>
        env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, `tier-retry-${i}`, Date.now()),
      ),
    );
    sent.mockRejectedValueOnce(new Error("offline"));
    expect((await upload(token, await guest(token,"Tier26"))).status).toBe(201);
    const claimed = await env.DB.prepare("SELECT tier_limit_emailed_plan FROM events WHERE id = ?").bind(id).first<{ tier_limit_emailed_plan: string | null }>();
    expect(claimed!.tier_limit_emailed_plan).toBeNull();

    expect((await upload(token, await guest(token,"Tier27"))).status).toBe(201);
    expect(sentTo(email).filter((mail) => mail.text.includes("Your plan includes 25 guests."))).toHaveLength(2);
    expect((await upload(token, await guest(token,"Tier28"))).status).toBe(201);
    expect(sentTo(email)).toHaveLength(2);
  });

  it("sends a failed past-limit email from the five-minute job when no other guest arrives, exactly once", async () => {
    const email = "plans-past-job@example.com";
    const { id, token } = await createEvent(email);
    await env.DB.batch(
      Array.from({ length: 10 }, (_, i) =>
        env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, `job-${i}`, Date.now()),
      ),
    );
    await env.DB.prepare("UPDATE events SET near_limit_emailed_at = ? WHERE id = ?").bind(Date.now(), id).run();
    sent.mockRejectedValueOnce(new Error("offline"));
    expect((await upload(token, await guest(token, "Eleventh"))).status).toBe(201);
    expect(sent).toHaveBeenCalledTimes(1);

    await plans.everyFiveMinutes!(env);
    expect(sentTo(email).map((mail) => mail.subject)).toEqual(["Photos held for you: Plan party", "Photos held for you: Plan party"]);
    const row = await env.DB.prepare("SELECT past_limit_emailed_at, limit_email_failed_at FROM events WHERE id = ?")
      .bind(id)
      .first<{ past_limit_emailed_at: number | null; limit_email_failed_at: number | null }>();
    expect(row!.past_limit_emailed_at).not.toBeNull();
    expect(row!.limit_email_failed_at).toBeNull();

    await plans.everyFiveMinutes!(env);
    expect((await upload(token, await guest(token, "Twelfth"))).status).toBe(201);
    expect(sentTo(email)).toHaveLength(2);
  });

  it("keeps trying a failed near-limit email from the five-minute job until it is sent", async () => {
    const email = "plans-near-job@example.com";
    const { id, token } = await createEvent(email);
    await env.DB.batch(Array.from({ length: 7 }, (_, i) => env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, `near-job-${i}`, Date.now())));
    sent.mockResolvedValueOnce(new Response("down", { status: 500 }));
    expect((await upload(token, await guest(token, "Eighth"))).status).toBe(201);
    sent.mockResolvedValueOnce(new Response("down", { status: 500 }));
    await plans.everyFiveMinutes!(env);
    await plans.everyFiveMinutes!(env);
    await plans.everyFiveMinutes!(env);
    expect(sentTo(email).map((mail) => mail.subject)).toEqual(Array.from({ length: 3 }, () => "Close to the free limit: Plan party"));
  });

  it("sends a failed paid tier email from the five-minute job once", async () => {
    const email = "plans-tier-job@example.com";
    const { id, token } = await createEvent(email);
    await env.DB.prepare("UPDATE events SET plan = 'guests_25' WHERE id = ?").bind(id).run();
    await env.DB.batch(
      Array.from({ length: 25 }, (_, i) =>
        env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, `tier-job-${i}`, Date.now()),
      ),
    );
    sent.mockRejectedValueOnce(new Error("offline"));
    expect((await upload(token, await guest(token, "Tier26"))).status).toBe(201);
    await plans.everyFiveMinutes!(env);
    await plans.everyFiveMinutes!(env);
    expect(sentTo(email).filter((mail) => mail.text.includes("Your plan includes 25 guests."))).toHaveLength(2);
  });

  it("sends nothing from the five-minute job once a limit email got through", async () => {
    const email = "plans-job-sent@example.com";
    const { id, token } = await createEvent(email);
    await env.DB.batch(Array.from({ length: 10 }, (_, i) => env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(id, `sent-job-${i}`, Date.now())));
    expect((await upload(token, await guest(token, "Eleventh"))).status).toBe(201);
    const before = sentTo(email).length;
    expect(before).toBe(2);
    await plans.everyFiveMinutes!(env);
    expect(sentTo(email)).toHaveLength(before);
  });

  it("forgets counted guests when the event expires", async () => {
    const { id, token } = await createEvent("plans-expiry@example.com");
    expect((await upload(token, await guest(token,"Ivy"))).status).toBe(201);
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, id).run();
    await runExpiry(env);
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM event_guests WHERE event_id = ?").bind(id).first<{ n: number }>();
    expect(left!.n).toBe(0);
  });
});
