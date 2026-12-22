import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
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

async function addEvent(email: string, token: string, name: string) {
  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(email, name, "2026-06-01", token, Date.now())
    .run();
}

describe("share links", () => {
  it("shows the event name and date at the share link", async () => {
    const token = "a".repeat(32);
    await addEvent("h@example.com", token, "Anna & Ben");
    const response = await exports.default.fetch(`${ORIGIN}/e/${token}`, {
      headers: { cookie: "guest_name=Zoe" },
    });
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain("Anna &#38; Ben");
    expect(body).toContain("Mon 1 Jun");
  });

  it("returns the same plain 404 for unknown and malformed tokens", async () => {
    const unknown = await exports.default.fetch(`${ORIGIN}/e/${"b".repeat(32)}`);
    const malformed = await exports.default.fetch(`${ORIGIN}/e/nope`);

    expect(unknown.status).toBe(404);
    expect(malformed.status).toBe(404);
    expect(await unknown.text()).toBe(await malformed.text());
    expect(unknown.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(malformed.headers.get("content-type")).toBe("text/html; charset=utf-8");
  });

  it("shows the host's event page with link, copy button and QR code", async () => {
    const token = "c".repeat(32);
    await addEvent("owner@example.com", token, "Mine");
    await addEvent("other@example.com", "d".repeat(32), "Not mine");
    const cookie = await signIn("owner@example.com");
    const id = (await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>())!.id;
    const body = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie } })).text();

    expect(body).toContain(`http://localhost:8787/e/${token}`);
    expect(body).toContain("Copy link");
    expect(body).toContain("<svg");
    expect(body).toContain('class="share icon"');
    const src = /<script type="module" src="(\/assets\/host-share\.[^"]+)"/.exec(body)![1]!;
    expect(body).not.toContain("<script>");
    expect(await (await exports.default.fetch(`${ORIGIN}${src}`)).text()).toContain("navigator.share");
    expect(body).toContain(".qr .tile { background: #fff;");
    expect(body).toContain(`>localhost:8787</span><span class="link-path">/e/cccc…ccc</span>`);
    expect(body).toContain('aria-label="Copy link"');
    expect(body).not.toContain("Not mine");
  });
});

describe("guest name", () => {
  const token = "e".repeat(32);
  const submit = (name: string, target = token) =>
    exports.default.fetch(`${ORIGIN}/e/${target}/name`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ name }),
    });

  it("asks for a name on first visit and remembers it afterwards", async () => {
    await addEvent("h@example.com", token, "Party");
    const first = await (await exports.default.fetch(`${ORIGIN}/e/${token}`)).text();
    expect(first).toContain('<dialog id="name-sheet"');
    expect(first.match(/<dialog id="me-sheet"[\s\S]*?<\/dialog>/)![0]).not.toContain("<form");
    expect(first.match(/<dialog id="me-sheet"[\s\S]*?<\/dialog>/)![0]).toContain('id="invite-someone"');
    expect(first).not.toContain('aria-label="Change your name, now');
    expect(first).toContain('<span class="action-label" id="me-name">Add name</span>');

    const saved = await submit("  Zoë  ");
    expect(saved.status).toBe(303);
    expect(saved.headers.get("location")).toBe(`/e/${token}`);
    const cookie = saved.headers.get("set-cookie")!.split(";")[0]!;

    const page = await (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie } })).text();
    expect(page).toContain("Mon 1 Jun");
    expect(page).toContain('aria-label="Change your name, now Zoë">');
    expect(page).toContain('<span class="action-icon" id="me-initial" aria-hidden="true">Z</span><span class="action-label" id="me-name">Zoë</span>');
    expect(page).toContain(`<dialog id="me-sheet" class="sheet"`);
    expect(page).not.toContain("Expires in");
  });

  it("shows a guest how many photos they added on their name pill", async () => {
    const token = "8".repeat(32);
    await addEvent("h@example.com", token, "Count");
    const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>();
    const mine = "c3c3c3c3-0000-0000-0000-000000000003";
    for (const [id, guest] of [["p1", mine], ["p2", mine], ["p3", "d4d4d4d4-0000-0000-0000-000000000004"]] as const) {
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id) VALUES (?, ?, 'Zoë', 'image/jpeg', ?, ?)")
        .bind(id, event!.id, Date.now(), guest)
        .run();
    }
    const cookie = `guest_name=${encodeURIComponent("Zoë")}; guest_id_${token}=${mine}`;
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie } })).text();
    expect(page).toContain('aria-label="Change your name, now Zoë, 2 photos added"');
    expect(page).toContain('<span id="me-count">2</span>');
  });

  it("uses the same name cookie at another event", async () => {
    const other = "f".repeat(32);
    await addEvent("h@example.com", other, "Trip");
    const cookie = (await submit("Sam")).headers.get("set-cookie")!.split(";")[0]!;
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${other}`, { headers: { cookie } })).text();
    expect(page).toContain('aria-label="Change your name, now Sam"');
  });

  it("rejects empty and overlong names and unknown events", async () => {
    expect((await submit("   ")).status).toBe(400);
    expect((await submit("x".repeat(101))).status).toBe(400);
    expect((await submit("Sam", "9".repeat(32))).status).toBe(404);
  });
});
