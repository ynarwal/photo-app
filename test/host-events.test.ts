import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EVENT_NAME_MAX } from "../src/features/host-home/new-event";
import { openSignInLink } from "./open-sign-in-link";

const ORIGIN = "https://example.com";

afterEach(() => vi.restoreAllMocks());

async function signIn(email: string) {
  const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
  await exports.default.fetch(`${ORIGIN}/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email }),
  });
  const link = JSON.parse(String(spy.mock.calls[0]![1]?.body)).text.match(/https:\/\/\S+/)[0] as string;
  vi.restoreAllMocks();
  const response = await openSignInLink(link);
  return response.headers.get("set-cookie")!.split(";")[0]!;
}

function create(cookie: string, fields: Record<string, string>) {
  return exports.default.fetch(`${ORIGIN}/host`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
  });
}

async function list(cookie: string) {
  return (await exports.default.fetch(`${ORIGIN}/host`, { headers: { cookie } })).text();
}

describe("host events", () => {
  it("creates an event owned by the host and lists newest first", async () => {
    const cookie = await signIn("create@example.com");
    expect((await create(cookie, { name: "First party", date: "2026-06-01" })).status).toBe(303);
    await create(cookie, { name: "Second party", date: "2026-07-01" });

    const body = await list(cookie);
    expect(body).toContain("First party");
    expect(body.indexOf("Second party")).toBeLessThan(body.indexOf("First party"));
    const row = await env.DB.prepare("SELECT host_email, event_date, share_token FROM events WHERE name = ?")
      .bind("First party")
      .first<{ host_email: string; event_date: string; share_token: string }>();
    expect(row?.host_email).toBe("create@example.com");
    expect(row?.event_date).toBe("2026-06-01");
    expect(row?.share_token).toMatch(/^[0-9a-f]{32}$/);
  });

  it("never shows another host’s events", async () => {
    const a = await signIn("a-host@example.com");
    const b = await signIn("b-host@example.com");
    await create(a, { name: "Secret of A", date: "2026-06-01" });

    expect(await list(b)).not.toContain("Secret of A");
  });

  it("rejects an empty name or missing date with a message", async () => {
    const cookie = await signIn("invalid@example.com");
    const noName = await create(cookie, { name: "   ", date: "2026-06-01" });
    const noDate = await create(cookie, { name: "Nameless date", date: "" });
    const badDate = await create(cookie, { name: "Bad date", date: "2026-02-31" });

    expect(noName.status).toBe(400);
    const noNameHtml = await noName.text();
    expect(noNameHtml).toContain("Please enter an event name.");
    expect(noNameHtml).toContain('aria-invalid="true"');
    expect(noNameHtml).toContain('aria-describedby="name-error"');
    expect(noNameHtml).toContain('id="name-error"');
    expect(noDate.status).toBe(400);
    expect(await noDate.text()).toContain("Please choose the event date.");
    expect(badDate.status).toBe(400);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE host_email = ?")
      .bind("invalid@example.com")
      .first<{ n: number }>();
    expect(count?.n).toBe(0);
  });

  it("redirects signed-out posts to login", async () => {
    const response = await create("", { name: "X", date: "2026-06-01" });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toContain("/login");
  });

  async function addPhoto(eventName: string, id: string, createdAt: number) {
    const event = await env.DB.prepare("SELECT id FROM events WHERE name = ?").bind(eventName).first<{ id: number }>();
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Cleo', 'image/jpeg', ?)")
      .bind(id, event!.id, createdAt)
      .run();
  }

  it("lists each event as a card with a placeholder initial when it has no photos", async () => {
    const cookie = await signIn("theme@example.com");
    await create(cookie, { name: "row party", date: "2026-06-01" });
    const page = await list(cookie);
    expect(page).toMatch(/<a class="row" href="\/host\/events\/\d+"><span class="cover letter" style="background: #1f4fd8" aria-hidden="true">R<\/span>/);
    expect(page).toContain("<strong>row party</strong>");
    expect(page).toContain("· 0 photos</small>");
    expect(page).not.toContain("<img");
    expect(page).not.toContain("Revoke link");
    expect(page).toContain('<dialog id="new-sheet" class="sheet"');
    expect(page).toContain('<body class="host">');
    expect(page).toContain("You’ll get a link and a QR code to share.");
    expect(page).toContain('<a class="new-event" href="/host/new">New event</a>');
    expect(page).not.toContain('<p class="signed-in">');
    expect(page).toContain('<small class="left">Kept 90 more days</small>');
  });

  it("stamps an expired event with a label instead of days left", async () => {
    const cookie = await signIn("stamp@example.com");
    await create(cookie, { name: "Old party", date: "2026-06-01" });
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE name = 'Old party'").bind(Date.now() - 1000).run();
    const page = await list(cookie);
    expect(page).toContain('<small class="stamp">Expired</small>');
    expect(page).toContain("<strong>Old party</strong>");
    expect(page).not.toContain("more days");
  });

  it("shows the photo count and the newest photo’s thumbnail as the cover", async () => {
    const cookie = await signIn("cover@example.com");
    await create(cookie, { name: "Cover party", date: "2026-06-01" });
    const event = await env.DB.prepare("SELECT share_token FROM events WHERE name = ?")
      .bind("Cover party")
      .first<{ share_token: string }>();
    const older = "11111111-1111-1111-1111-111111111111";
    const newer = "22222222-2222-2222-2222-222222222222";
    await addPhoto("Cover party", older, 1000);
    await addPhoto("Cover party", newer, 2000);
    const page = await list(cookie);
    expect(page).toContain(`<img class="cover" src="/e/${event!.share_token}/photos/${newer}/thumb"`);
    expect(page).toContain('style="border-left: 4px solid #1f4fd8"');
    expect(page).not.toContain(older);
    expect(page).toContain("· 2 photos</small>");
    expect(page).not.toContain('class="cover" aria-hidden');
  });

  it("uses the singular for one photo", async () => {
    const cookie = await signIn("single@example.com");
    await create(cookie, { name: "Single", date: "2026-06-01" });
    await addPhoto("Single", "33333333-3333-3333-3333-333333333333", 1);
    expect(await list(cookie)).toContain("· 1 photo</small>");
  });

  it("never shows another host’s cover photo", async () => {
    const a = await signIn("cover-a@example.com");
    const b = await signIn("cover-b@example.com");
    await create(a, { name: "A cover", date: "2026-06-01" });
    await addPhoto("A cover", "44444444-4444-4444-4444-444444444444", 1);
    expect(await list(b)).not.toContain("44444444-4444-4444-4444-444444444444");
  });

  it("shows the empty state with one button to create an event when the host has no events", async () => {
    const page = await list(await signIn("empty@example.com"));
    expect(page).toContain("No events yet");
    expect(page).toContain("Create an event.");
    expect(page).toContain("Print the QR code.");
    expect(page).toContain("Watch photos arrive.");
    expect(page.match(/href="\/host\/new"/g)).toHaveLength(1);
    expect(page).toContain('<a class="start" href="/host/new">');
  });

  it("keeps the New event button when the host has events", async () => {
    const cookie = await signIn("button@example.com");
    await create(cookie, { name: "Has events", date: "2026-06-01" });
    const page = await list(cookie);
    expect(page).toContain('<a class="fab" href="/host/new"');
    expect(page).not.toContain("No events yet");
    expect(page).not.toContain("Watch photos arrive.");
  });

  it("focuses the event name field on the new-event page", async () => {
    const cookie = await signIn("autofocus@example.com");
    const page = await (await exports.default.fetch(`${ORIGIN}/host/new`, { headers: { cookie } })).text();
    expect(page).toMatch(/<input type="text" name="name" autofocus enterkeyhint="next"/);
  });

  it("serves the new-event form with no date picked and requires sign-in", async () => {
    const cookie = await signIn("newform@example.com");
    const page = await (await exports.default.fetch(`${ORIGIN}/host/new`, { headers: { cookie } })).text();
    expect(page).toContain('<form method="post" action="/host"');
    expect(page).toMatch(/<input type="date" name="date" value="" required/);
    expect(page).not.toContain(new Date().toISOString().slice(0, 10));
    expect(page).toContain("Create event");
    expect(page).not.toContain("class=\"events\"");

    const anon = await exports.default.fetch(`${ORIGIN}/host/new`, { redirect: "manual" });
    expect(anon.status).toBe(302);
    expect(anon.headers.get("location")).toContain("/login");
  });

  it("flags a new event so its page can show a confirmation toast", async () => {
    const cookie = await signIn("flash@example.com");
    const response = await create(cookie, { name: "Flash", date: "2027-01-15" });
    const id = response.headers.get("location")!.split("/").pop();
    expect(response.headers.get("set-cookie")).toContain(`event_created=1; Path=/host/events/${id}`);
  });

  it("re-renders the new-event form, not the list, with the values kept on error", async () => {
    const cookie = await signIn("keep@example.com");
    await create(cookie, { name: "Existing", date: "2026-06-01" });
    const body = await (await create(cookie, { name: "Kept name", date: "2026-02-31" })).text();
    expect(body).toContain("Please enter a valid event date.");
    expect(body).toContain('value="Kept name"');
    expect(body).toContain('value="2026-02-31"');
    expect(body).toContain("<h1>New event</h1>");
    expect(body).not.toContain("Existing");
  });

  it("orders upcoming events soonest first and past events newest first by event date", async () => {
    const cookie = await signIn("order@example.com");
    const nextYear = new Date().getUTCFullYear() + 1;
    const dates = [`${nextYear}-09-01`, "2020-01-01", `${nextYear}-03-01`, "2021-01-01", "2019-01-01"];
    for (const [i, date] of dates.entries()) await create(cookie, { name: `Ordered ${i}`, date });

    const body = await list(cookie);
    const order = [2, 0, 3, 1, 4].map((i) => body.indexOf(`Ordered ${i}`));
    expect(order.every((position) => position >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("breaks event-date ties by creation time", async () => {
    const cookie = await signIn("tie@example.com");
    await create(cookie, { name: "Tie early", date: "2020-05-05" });
    await create(cookie, { name: "Tie late", date: "2020-05-05" });
    await env.DB.prepare("UPDATE events SET created_at = ? WHERE name = ?").bind(1000, "Tie late").run();
    await env.DB.prepare("UPDATE events SET created_at = ? WHERE name = ?").bind(2000, "Tie early").run();

    const body = await list(cookie);
    expect(body.indexOf("Tie early")).toBeLessThan(body.indexOf("Tie late"));
  });

  it("counts only approved photos in the event list", async () => {
    const cookie = await signIn("count@example.com");
    await create(cookie, { name: "Counted", date: "2026-06-01" });
    const event = await env.DB.prepare("SELECT id FROM events WHERE name = ?").bind("Counted").first<{ id: number }>();
    for (const [id, approved] of [["count-ok", 1], ["count-pending", 0]] as const) {
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?)")
        .bind(id, event!.id, Date.now(), approved)
        .run();
    }

    const body = await list(cookie);
    expect(body).toContain("1 photo");
    expect(body).not.toContain("2 photos");
  });
});

it("refuses a name that is too long, keeping what was typed and creating nothing", async () => {
  const cookie = await signIn("long-name@example.com");
  const refused = await create(cookie, { name: "n".repeat(EVENT_NAME_MAX + 1), date: "2026-06-01" });
  expect(refused.status).toBe(400);
  const html = await refused.text();
  expect(html).toContain(`The event name must be ${EVENT_NAME_MAX} characters or fewer.`);
  expect(html).toContain("n".repeat(EVENT_NAME_MAX + 1));
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE host_email = 'long-name@example.com'").first("n")).toBe(0);
});
