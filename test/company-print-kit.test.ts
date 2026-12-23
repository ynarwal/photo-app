import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import type { Theme } from "../src/core/theme";

const MAIN = "https://example.com";
const HOST_EMAIL = "print-kit@example.com";
const COOKIE = "session=tok-company-print-kit";
const HOST_LOGO = "c1".repeat(16);
const ROSE_FILL = "#c2335f";
const COBALT_FILL = "#1f4fd8";
const OUR_NAMES = ["everyone.camera", "everyone<span", "wm-dot", new URL(SITE_ORIGIN).host];

const PAID = "f1".repeat(16);
const UNPAID = "f2".repeat(16);
const PERSONAL = "f3".repeat(16);
const NO_LOGO = "f4".repeat(16);
const ids: Record<string, number> = {};

const THEME = {
  appName: "Acme Photos",
  colours: {
    light: { background: "#fbf7ee", text: "#14213d", mutedText: "#4a4a4a", brand: "#0b3d91", onBrand: "#ffffff" },
    dark: { background: "#101820", text: "#f2f2f2", mutedText: "#b8b8b8", brand: "#ffcc00", onBrand: "#101820" },
  },
  corners: "round",
  header: "filled",
  logo: "acme-logo.png",
  icon: null,
  preview: null,
  headingFont: null,
  bodyFont: null,
  headerImage: null,
  privacyUrl: null,
} satisfies Theme;

async function hash(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function makeSite(name: string, hostname: string, theme: Theme): Promise<number> {
  const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES (?, ?) RETURNING id").bind(name, Date.now()).first<{ id: number }>();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?, ?, 1)").bind(hostname, site!.id),
    env.DB.prepare("INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (?, 1, ?, ?)").bind(site!.id, JSON.stringify(theme), Date.now()),
    env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, ?)").bind(site!.id, HOST_EMAIL, Date.now()),
  ]);
  return site!.id;
}

// Every event has a rose band and a logo of its own, as a host's saved brand would give it.
async function makeEvent(token: string, plan: string, siteId: number | null): Promise<void> {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, site_id, wrapper, logo) VALUES (?, 'Launch party', '2026-06-01', ?, ?, ?, ?, 'rose', ?) RETURNING id",
  )
    .bind(HOST_EMAIL, token, Date.now(), plan, siteId, HOST_LOGO)
    .first<{ id: number }>();
  ids[token] = row!.id;
}

async function kit(token: string, layout: string) {
  const res = await exports.default.fetch(`${MAIN}/host/events/${ids[token]}/cards?layout=${layout}`, { headers: { cookie: COOKIE } });
  expect(res.status).toBe(200);
  const html = await res.text();
  const sheet = html.slice(html.indexOf('<section class="sheet'), html.indexOf("</section>"));
  return { html, sheet };
}

beforeAll(async () => {
  const acme = await makeSite("Acme", "photos.acme.test", THEME);
  const plain = await makeSite("Plain", "photos.plain.test", { ...THEME, appName: "Plain Pictures", logo: null });
  await env.PHOTOS.put(`sites/${acme}/acme-logo.png`, new Uint8Array([137, 80, 78, 71]), { httpMetadata: { contentType: "image/png" } });
  await makeEvent(PAID, "guests_50", acme);
  await makeEvent(UNPAID, "free", acme);
  await makeEvent(PERSONAL, "guests_50", null);
  await makeEvent(NO_LOGO, "guests_50", plain);
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash("tok-company-print-kit"), HOST_EMAIL, Date.now() + 3600_000)
    .run();
});

describe("a paid company event's print kit", () => {
  it("prints in the company's light colours with its logo and app name, and nothing of ours or the host's", async () => {
    for (const layout of ["a6", "tent", "a4"]) {
      const { html, sheet } = await kit(PAID, layout);
      expect(html).toContain("background: #fbf7ee; color: #14213d; font-family: var(--font);");
      expect(html).toContain("letter-spacing: -0.02em; color: #14213d;");
      expect(html).toContain(".face .when { order: -1; font-size: 3.2cqw; color: #4a4a4a; }");
      expect(html).toContain("height: 1.2cqw; background: #0b3d91; }");
      expect(html).toContain("border-top: 4cqw solid #0b3d91; color: #14213d;");
      expect(sheet).toContain(`<img class="logo" src="/e/${PAID}/theme/acme-logo.png" alt="Acme Photos">`);
      expect(sheet).toContain('<span class="origin">photos.acme.test</span>');
      expect(html).not.toContain(ROSE_FILL);
      expect(html).not.toContain("#ffcc00");
      expect(html).not.toContain(`/logo/${HOST_LOGO}`);
      for (const name of OUR_NAMES) expect(sheet).not.toContain(name);
    }
  });

  it("names the company's app where its logo would go when the theme has none", async () => {
    for (const layout of ["a6", "tent", "a4"]) {
      const { html, sheet } = await kit(NO_LOGO, layout);
      expect(sheet).toContain('<span class="logo app-name">Plain Pictures</span>');
      expect(sheet).not.toContain("<img");
      expect(html).not.toContain(`/logo/${HOST_LOGO}`);
    }
  });

  it("serves the company's logo to the signed-in host on our address, so the printed sheet shows it", async () => {
    const res = await exports.default.fetch(`${MAIN}/e/${PAID}/theme/acme-logo.png`, { headers: { cookie: COOKIE } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
  });
});

describe("other events' print kits", () => {
  it("print on white paper in our own look, never the colour or logo the event was once given", async () => {
    for (const token of [UNPAID, PERSONAL]) {
      const { html, sheet } = await kit(token, "a4");
      expect(html).toContain("background: #fff; color: #1b1b1b; font-family: var(--font);");
      expect(html).toMatch(/\.sheet\.a4 \.band \{[^}]*background: #fff; color: #1b1b1b;/);
      expect(html).not.toContain(COBALT_FILL);
      expect(html).not.toContain(ROSE_FILL);
      expect(html).not.toContain(HOST_LOGO);
      expect(sheet).not.toContain("logo");
      expect(html).not.toContain("#0b3d91");
    }
  });
});
