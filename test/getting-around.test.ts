import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "9a".repeat(16);
const HOST = "session=s-around";
const OTHER_HOST = "session=s-around-other";
let eventId: number;

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

beforeAll(async () => {
  const addSession = env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)");
  await env.DB.batch([
    addSession.bind(await sha256("s-around"), "around@example.com", Date.now() + 3_600_000),
    addSession.bind(await sha256("s-around-other"), "other@example.com", Date.now() + 3_600_000),
  ]);
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('around@example.com', 'Lake & hill', '2026-06-01', ?, ?) RETURNING id")
    .bind(TOKEN, Date.now())
    .first<{ id: number }>();
  eventId = row!.id;
});

const visit = (path: string, cookie = "") => exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie }, redirect: "manual" });
const htmlOf = async (path: string, cookie = "") => (await visit(path, cookie)).text();

describe("going back", () => {
  it("goes from the print kit to its event, by name", async () => {
    const html = await htmlOf(`/host/events/${eventId}/cards`, HOST);
    expect(html).toMatch(new RegExp(`<a class="back" href="/host/events/${eventId}"><svg[^>]*>.*?</svg><span>Lake &#38; hill</span></a>`));
  });

  it("goes from a new event to the event list", async () => {
    expect(await htmlOf("/host/new", HOST)).toMatch(/<a class="back" href="\/host"><svg[^>]*>.*?<\/svg><span>Your events<\/span><\/a>/);
  });

  it.each(["/login", "/privacy", "/terms", "/nowhere", "/", "/weddings", "/street-parties", "/pricing", "/gift", "/organisers", "/feedback"])("goes home from the site's name on %s", async (path) => {
    expect(await htmlOf(path)).toContain('<a class="wordmark" href="/">');
  });

  it.each([
    ["/demo", "/"],
    ["/demo?kind=trip", "/trips"],
  ])("goes back from the sample event %s to the page it came from", async (path, home) => {
    expect(await htmlOf(path)).toContain(`<header id="top"><a class="demo-home" href="${home}" aria-label="Back to everyone.camera">`);
  });
});

describe("an event page opened by someone who isn't its signed-in host", () => {
  it("offers to sign in, and never names the event or its number", async () => {
    for (const cookie of ["", OTHER_HOST]) {
      const response = await visit(`/host/events/${eventId}`, cookie);
      expect(response.status).toBe(404);
      const html = await response.text();
      expect(html).toContain('<a class="home" href="?sign-in">Sign in</a>');
      expect(html).not.toContain(`events/${eventId}`);
      expect(html).not.toContain("Lake");
    }
  });

  it.each(["", "/cards", "/upgrade"])("comes back to the same page after signing in: %s", async (page) => {
    const path = `/host/events/${eventId}${page}`;
    const toSignIn = await visit(`${path}?sign-in`);
    expect(toSignIn.status).toBe(302);
    const signIn = new URL(toSignIn.headers.get("location")!);
    expect(signIn.pathname).toBe("/login");
    expect(await htmlOf(signIn.pathname + signIn.search)).toContain(`<input type="hidden" name="next" value="${path}">`);
  });

  it("sends an event that doesn't exist to sign in the same way", async () => {
    const real = await visit(`/host/events/${eventId}?sign-in`);
    const missing = await visit("/host/events/999999?sign-in");
    expect(missing.status).toBe(real.status);
    expect(missing.headers.get("location")).toBe(real.headers.get("location")!.replace(String(eventId), "999999"));
  });

  it("opens the event for its host even with the sign-in link in the address", async () => {
    expect((await visit(`/host/events/${eventId}?sign-in`, HOST)).status).toBe(200);
  });
});

describe("landmarks and headings", () => {
  const pages = () => [
    { path: "/", cookie: "" },
    { path: "/login", cookie: "" },
    { path: "/privacy", cookie: "" },
    { path: "/terms", cookie: "" },
    { path: "/nowhere", cookie: "" },
    { path: "/demo", cookie: "" },
    { path: `/e/${TOKEN}`, cookie: "" },
    { path: `/e/${TOKEN}`, cookie: HOST },
    { path: "/host", cookie: HOST },
    { path: "/host/new", cookie: HOST },
    { path: `/host/events/${eventId}`, cookie: HOST },
    { path: `/host/events/${eventId}/cards`, cookie: HOST },
  ];

  it("gives every page one main region and one main heading", async () => {
    for (const { path, cookie } of pages()) {
      const html = await htmlOf(path, cookie);
      expect(html.match(/<main[ >]/g), path).toHaveLength(1);
      expect(html.match(/<h1[ >]/g), path).toHaveLength(1);
    }
  });

  it("starts each host page with a link past the header", async () => {
    const hostPages = pages().filter(({ path }) => path.startsWith("/host"));
    expect(hostPages).toHaveLength(4);
    for (const { path, cookie } of hostPages) {
      const html = await htmlOf(path, cookie);
      expect(html, path).toMatch(/<body class="host"><a class="skip-link" href="#main">Skip to content<\/a><header/);
      expect(html, path).toContain('<main id="main" tabindex="-1">');
    }
  });
});

it("links each page of the event from the row at its top, marking the one open, which holds its part", async () => {
  const pages = [
    { label: "Share", path: `/host/events/${eventId}`, id: "share" },
    { label: "Look", path: `/host/events/${eventId}/guest-page`, id: "guest-page" },
    { label: "Settings", path: `/host/events/${eventId}/settings`, id: "settings" },
    { label: "Stats", path: `/host/events/${eventId}/stats`, id: "stats" },
  ];
  for (const open of pages) {
    const html = await htmlOf(open.path, HOST);
    const nav = html.match(/<nav id="section-nav" aria-label="Event pages">(.*?)<\/nav>/)![1]!;
    const links = [...nav.matchAll(/<a href="([^"]+)"( aria-current="page")?>([^<]+)<\/a>/g)];
    expect(links.map((link) => link[3]), open.label).toEqual(pages.map((page) => page.label));
    expect(links.map((link) => link[1]), open.label).toEqual(pages.map((page) => page.path));
    expect(links.map((link) => link[2] !== undefined), open.label).toEqual(pages.map((page) => page === open));
    for (const { id } of pages) expect(html.match(new RegExp(` id="${id}"`, "g")) ?? [], `${id} on ${open.label}`).toHaveLength(id === open.id ? 1 : 0);
  }
});
