import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "cloudflare:test";
import worker from "../src/index";
import type { Theme } from "../src/core/theme";
import { themeCss } from "../src/core/theme-css";

const TOKEN = "0123456789abcdef0123456789abcdef";

afterEach(() => vi.restoreAllMocks());

describe("unhandled errors", () => {
  it("shows a friendly 500 page and logs the route without the share token", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const brokenDb = {
      prepare() {
        throw new Error("database is down");
      },
    };
    const brokenEnv = { ...env, DB: brokenDb } as unknown as Env;
    const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

    const response = await worker.fetch(new Request(`${SITE_ORIGIN}/e/${TOKEN}`), brokenEnv, ctx);

    expect(response.status).toBe(500);
    expect(response.headers.get("content-type")).toContain("text/html");
    const page = await response.text();
    expect(page).toContain("Something went wrong");
    expect(page).toContain("Try again in a moment");
    expect(page).toContain('If it keeps happening, tell us at <a href="mailto:hello@example.test">hello@example.test</a>.');
    expect(page).toContain("Reload</button>");
    expect(page).toContain(".not-found p a { color: var(--fg); }");
    expect(page).toContain('<header class="band"><a class="wordmark" href="/">everyone<span class="wm-dot">.</span>camera</a></header>');
    expect(page).not.toContain("database is down");
    expect(response.headers.get("content-security-policy")).toContain("script-src-attr 'unsafe-hashes' 'sha256-");
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0]![0]);
    const [summary, ...stack] = line.split("\n");
    expect(summary).toBe("500 GET /e/:token: database is down");
    expect(stack.join("\n")).toMatch(/^Error: database is down\n\s+at /);
    expect(line).not.toContain(TOKEN);
  });

  it("shows neither our name nor our icon on an address that isn't ours when the database is down too", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const brokenDb = {
      prepare() {
        throw new Error("database is down");
      },
    };
    const brokenEnv = { ...env, DB: brokenDb } as unknown as Env;
    const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

    const response = await worker.fetch(new Request(`https://photos.umbrella.test/e/${TOKEN}`), brokenEnv, ctx);

    expect(response.status).toBe(500);
    const page = await response.text();
    expect(page).toContain("Something went wrong");
    expect(page).toContain("Reload</button>");
    expect(page).toContain('<header class="band"><span class="wordmark"></span></header>');
    for (const ours of ["everyone.camera", "everyone<span", "wm-dot", "/icon.svg", "/icon-180.png", new URL(SITE_ORIGIN).host]) expect(page).not.toContain(ours);
    expect(response.headers.get("content-security-policy")).toContain("script-src-attr 'unsafe-hashes' 'sha256-");
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("on a company's address names its app and wears its theme instead of ours", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const theme = {
      appName: "Umbrella Photos",
      colours: {
        light: { background: "#ffffff", text: "#1b1b1b", mutedText: "#555555", brand: "#0b3d91", onBrand: "#ffffff" },
        dark: { background: "#101820", text: "#f2f2f2", mutedText: "#b8b8b8", brand: "#ffcc00", onBrand: "#101820" },
      },
      corners: "round",
      header: "rule",
      logo: "logo-0a0b0c0d.png",
      headingFont: null,
      bodyFont: null,
      headerImage: null,
      icon: null,
      preview: null,
      privacyUrl: null,
    } satisfies Theme;
    const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Umbrella', ?) RETURNING id").bind(Date.now()).first<{ id: number }>();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES ('photos.umbrella.test', ?, 1)").bind(site!.id),
      env.DB.prepare("INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (?, 1, ?, ?)").bind(site!.id, JSON.stringify(theme), Date.now()),
    ]);
    const brokenBucket = {
      get() {
        throw new Error("bucket is down");
      },
    };
    const brokenEnv = { ...env, PHOTOS: brokenBucket } as unknown as Env;
    const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

    const response = await worker.fetch(new Request(`https://photos.umbrella.test/theme/${theme.logo}`), brokenEnv, ctx);

    expect(response.status).toBe(500);
    const page = await response.text();
    expect(page).toContain("Something went wrong");
    expect(page).toContain("Reload</button>");
    expect(page).toContain('<header class="band"><span class="wordmark">Umbrella Photos</span></header>');
    expect(page).toContain(themeCss(theme, site!.id));
    for (const ours of ["everyone.camera", "everyone<span", "wm-dot", new URL(SITE_ORIGIN).host]) expect(page).not.toContain(ours);
    expect(response.headers.get("content-security-policy")).toContain("script-src-attr 'unsafe-hashes' 'sha256-");
    expect(log).toHaveBeenCalledTimes(1);
  });
});
