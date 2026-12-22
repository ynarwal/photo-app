import { textWithCss } from "./stylesheet";
import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "e5".repeat(16);
const COOKIE = "session=tok-cards";
let id = 0;

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

beforeAll(async () => {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind("cards@example.com", "Anna & Ben", "2026-06-01", TOKEN, Date.now())
    .first<{ id: number }>();
  id = row!.id;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash("tok-cards"), "cards@example.com", Date.now() + 3600_000)
    .run();
});

async function cards(layout?: string) {
  const query = layout ? `?layout=${layout}` : "";
  const res = await exports.default.fetch(`${ORIGIN}/host/events/${id}/cards${query}`, { headers: { cookie: COOKIE } });
  return { status: res.status, text: await textWithCss(res) };
}

describe("print cards", () => {
  it("shows name, date, QR, instruction and link in each layout", async () => {
    for (const [layout, faces, size] of [["a6", 1, "A6"], ["tent", 2, "A4 landscape"], ["a4", 1, "A4"]] as const) {
      const { status, text } = await cards(layout);
      expect(status).toBe(200);
      expect(text.match(/class="qr"><svg/g)?.length).toBe(faces);
      expect(text).toContain("Anna &#38; Ben");
      expect(text).toContain("Mon 1 Jun");
      expect(text).toContain("Scan to add your photos, no app needed");
      if (layout === "a6") {
        expect(text).toContain(`/e/${TOKEN.slice(0, 6)}…`);
        expect(text).not.toContain(TOKEN);
      } else {
        expect(text).toContain(`<span class="origin">localhost:8787</span>/e/<wbr/>${TOKEN}`);
      }
      expect(text).toContain(`size: ${size};`);
    }
  });

  it("falls back to the A6 card for an unknown layout", async () => {
    expect((await cards("bogus")).text).toContain("size: A6;");
  });

  it("is linked from the host event page and needs a host session", async () => {
    const page = await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: COOKIE } });
    expect(await page.text()).toContain(`href="/host/events/${id}/cards"`);
    const anon = await exports.default.fetch(`${ORIGIN}/host/events/${id}/cards`);
    expect(anon.status).toBe(404);
  });
});

async function kitFor(column: string, value: string | number, layout: string) {
  const token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare(`INSERT INTO events (host_email, name, event_date, share_token, created_at, ${column}) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`)
    .bind("cards@example.com", "Kit party", "2026-06-01", token, Date.now(), value)
    .first<{ id: number }>();
  const res = await exports.default.fetch(`${ORIGIN}/host/events/${row!.id}/cards?layout=${layout}`, { headers: { cookie: COOKIE } });
  return { token, text: await textWithCss(res) };
}

describe("print kit", () => {
  it("offers Cards, Table tent and Welcome sign, with the tent’s top half upside down", async () => {
    const { text } = await cards("tent");
    expect(text).toContain(">Cards</a>");
    expect(text).toContain(">Table tent</a>");
    expect(text).toContain(">Welcome sign</a>");
    expect(text.match(/class="face flip"/g)?.length).toBe(1);
    expect(text.indexOf('class="face flip"')).toBeLessThan(text.indexOf('class="face"'));
    expect(text).toContain("Fold along the dashed line");
  });

  it("prints the tent and sign on US Letter when asked, and keeps the A6 card size", async () => {
    expect((await cards("tent&paper=letter")).text).toContain("size: letter landscape;");
    expect((await cards("a4&paper=letter")).text).toContain("size: letter;");
    expect((await cards("a4&paper=bogus")).text).toContain("size: A4;");
    expect((await cards("a6&paper=letter")).text).toContain("size: A6;");
    expect((await cards("a4&paper=letter")).text).toContain(`href="/host/events/${id}/cards?layout=tent&#38;paper=letter"`);
  });

  it("says a password is needed without printing it", async () => {
    for (const layout of ["a6", "tent", "a4"]) {
      const { text } = await kitFor("password_hash", "pbkdf2$secret-hash", layout);
      expect(text).toContain("You’ll also need the password. Ask your host.");
      expect(text).not.toContain("secret-hash");
    }
    expect((await cards("a4")).text).not.toContain("need the password");
  });

  it("tells invite-only guests to use their emailed link", async () => {
    const { token, text } = await kitFor("invite_only", 1, "a4");
    expect(text).toContain("Invited? Open the link in your invite email, or scan to get it sent again");
    expect(text).not.toContain("Scan to add your photos");
    expect(text).toContain(`<span class="origin">localhost:8787</span>/e/<wbr/>${token}`);
  });

  it("tells invite-only guests of a password event that they need the password too", async () => {
    const token = crypto.randomUUID().replaceAll("-", "");
    const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, invite_only, password_hash) VALUES (?, ?, ?, ?, ?, 1, ?) RETURNING id")
      .bind("cards@example.com", "Kit party", "2026-06-01", token, Date.now(), "pbkdf2$secret-hash")
      .first<{ id: number }>();
    const res = await exports.default.fetch(`${ORIGIN}/host/events/${row!.id}/cards?layout=tent`, { headers: { cookie: COOKIE } });
    const text = await textWithCss(res);
    expect(text).toContain("Invited? Open the link in your invite email");
    expect(text).toContain("You’ll also need the password. Ask your host.");
    expect(text).not.toContain("secret-hash");
  });

  it("asks guests of a Just me event to see the photos, not add them", async () => {
    const { text } = await kitFor("just_me", 1, "tent");
    expect(text).toContain("Scan to see the photos, no app needed");
    expect(text).not.toContain("Scan to add your photos");
    const sign = await kitFor("just_me", 1, "a4");
    expect(sign.text).toContain('<div class="band">See the photos</div>');
    expect((await cards("a4")).text).toContain('<div class="band">Share your photos</div>');
  });
});

describe("print kit tabs", () => {
  it("use the same tab rules as the event page, with no cobalt pill of their own", async () => {
    const { text } = await cards("tent");
    expect(text).toContain(
      'body.event .tab[aria-pressed="true"], body.host .tabs a[aria-current] { background: var(--surface-3); box-shadow: var(--shadow-key); color: var(--fg); }',
    );
    expect(text).toContain("body.event .tab:hover, body.host .tabs a:hover { color: var(--fg); }");
    expect(text).not.toContain("body.host .tabs a[aria-current] { background: var(--wrapper-cobalt)");
  });
});

describe("print kit in Studio", () => {
  it("sets the name in near-black Albert Sans with the band colour only as stripes", async () => {
    const { text } = await cards("a6");
    expect(text).toContain(
      ".face h2 { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; flex: none; font: 600 4.6cqw/1.2 var(--font); letter-spacing: -0.02em; color: #1b1b1b;",
    );
    expect(text).not.toContain(".sheet.a6 .face h2, .sheet.tent .face h2 { color:");
    expect(text).toContain(".face .url.full { font: 500 3.2cqw/1.3 var(--mono); white-space: normal; }");
    expect(text).toContain(".sheet.tent .face + .face { border-top: 1px dashed #e4e5e8; }");
  });

  it("writes the welcome sign's band in sentence-case Albert Sans", async () => {
    const { text } = await cards("a4");
    const band = text.slice(text.indexOf(".sheet.a4 .band {"), text.indexOf("}", text.indexOf(".sheet.a4 .band {")));
    expect(band).toContain("font: 600 3.6cqw/1.2 var(--font); letter-spacing: normal;");
    expect(band).not.toContain("text-transform: uppercase");
  });

  it("shows the sheets as white paper with a soft shadow and a primary Print button", async () => {
    const { text } = await cards("tent");
    expect(text).toContain(
      "background: #fff; color: #1b1b1b; font-family: var(--font); border: 0; border-radius: 0; box-shadow: var(--shadow-1);",
    );
    expect(text).toContain("button.print { width: auto; min-height: 44px; margin: 0; padding: 0 18px; border-radius: var(--radius-button); background: var(--accent); border-color: var(--accent); color: var(--accent-fg);");
    expect(text).toContain("box-shadow: none; break-inside: avoid;");
  });
});

describe("print kit instruction line", () => {
  async function saveLine(line: string) {
    const body = new URLSearchParams({ line, layout: "tent" });
    return exports.default.fetch(`${ORIGIN}/host/events/${id}/kit-line`, { method: "POST", headers: { cookie: COOKIE, "content-type": "application/x-www-form-urlencoded" }, body, redirect: "manual" });
  }

  it("is remembered and shown in every layout, and clearing restores the default", async () => {
    const res = await saveLine("Share your photos of Maya and Theo");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/host/events/${id}/cards?layout=tent`);
    for (const layout of ["a6", "tent", "a4"]) {
      const { text } = await cards(layout);
      expect(text).toContain("Share your photos of Maya and Theo");
      expect(text).not.toContain("Scan to add your photos, no app needed");
    }
    await saveLine("");
    expect((await cards("a6")).text).toContain("Scan to add your photos, no app needed");
  });

  it("refuses a line over 60 characters", async () => {
    expect((await saveLine("x".repeat(61))).status).toBe(400);
    expect((await saveLine("x".repeat(60))).status).toBe(303);
    await saveLine("");
  });

  it("counts an emoji as one character", async () => {
    expect((await saveLine("📷".repeat(60))).status).toBe(303);
    expect((await saveLine("📷".repeat(61))).status).toBe(400);
    await saveLine("");
  });

  it("sends the host back to the layout and paper they were on, or to the cards", async () => {
    const back = async (fields: Record<string, string>) => {
      const body = new URLSearchParams({ line: "", ...fields });
      const res = await exports.default.fetch(`${ORIGIN}/host/events/${id}/kit-line`, { method: "POST", headers: { cookie: COOKIE, "content-type": "application/x-www-form-urlencoded" }, body, redirect: "manual" });
      return res.headers.get("location");
    };
    expect(await back({ layout: "a4", paper: "letter" })).toBe(`/host/events/${id}/cards?layout=a4&paper=letter`);
    expect(await back({ layout: "tent", paper: "a4" })).toBe(`/host/events/${id}/cards?layout=tent`);
    expect(await back({ layout: "poster", paper: "letter" })).toBe(`/host/events/${id}/cards?layout=a6&paper=letter`);
    expect(await back({})).toBe(`/host/events/${id}/cards?layout=a6`);
  });
});
