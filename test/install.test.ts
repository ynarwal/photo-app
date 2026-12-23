import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";

async function makeEvent(name: string, token: string) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind("install@example.com", name, "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

describe("installable app", () => {
  it("serves the host manifest", async () => {
    const res = await exports.default.fetch(`${ORIGIN}/manifest.webmanifest`);
    expect(res.status).toBe(200);
    const manifest = await res.json<Record<string, unknown>>();
    expect(manifest.name).toBe("everyone.camera");
    expect(manifest.short_name).toBe("everyone");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/host");
  });

  it("serves an event manifest named for the event that starts at its link", async () => {
    const token = "a".repeat(32);
    await makeEvent("Ana's wedding", token);
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}/manifest.webmanifest`);
    expect(res.status).toBe(200);
    const manifest = await res.json<Record<string, unknown>>();
    expect(manifest.name).toBe("Ana's wedding");
    expect(manifest.short_name).toBe("Ana's wedding");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe(`/e/${token}`);
  });

  it("404s the event manifest for unknown, malformed and revoked tokens", async () => {
    const old = "b".repeat(32);
    const id = await makeEvent("Revoked", old);
    const get = (token: string) => exports.default.fetch(`${ORIGIN}/e/${token}/manifest.webmanifest`);
    expect((await get("c".repeat(32))).status).toBe(404);
    expect((await get("nope")).status).toBe(404);
    expect((await get(old)).status).toBe(200);
    await env.DB.prepare("UPDATE events SET share_token = ? WHERE id = ?").bind("d".repeat(32), id).run();
    expect((await get(old)).status).toBe(404);
  });

  it("links the manifest, theme colours and touch icon from host and event pages", async () => {
    const token = "e".repeat(32);
    await makeEvent("Linked", token);
    const guest = await (await exports.default.fetch(`${ORIGIN}/e/${token}`)).text();
    expect(guest).toContain(`<link rel="manifest" href="/e/${token}/manifest.webmanifest">`);
    expect(guest).toContain('name="theme-color"');
    expect(guest).toContain('rel="apple-touch-icon" href="/icon-180.png"');
    expect(guest.match(/rel="icon"/g)).toHaveLength(1);
  });

  it.each(["/", "/weddings", "/pricing", "/privacy", "/terms", "/gift", "/organisers", "/feedback", "/login", "/demo", "/nowhere"])("shows the site's icon in the browser tab on %s", async (path) => {
    const page = await (await exports.default.fetch(`${ORIGIN}${path}`)).text();
    expect(page.match(/<link rel="icon" href="\/icon.svg" type="image\/svg\+xml">/g)).toHaveLength(1);
    expect(page).toContain('<link rel="apple-touch-icon" href="/icon-180.png">');
  });

  it("gives Android an icon it can crop to its own shape, with every dot inside the part it always shows", async () => {
    const manifest = await (await exports.default.fetch(`${ORIGIN}/manifest.webmanifest`)).json<{ icons: Record<string, string>[] }>();
    expect(manifest.icons).toContainEqual({ src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" });
    const svg = await (await exports.default.fetch(`${ORIGIN}/icon.svg`)).text();
    const dots = [...svg.matchAll(/cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)].map(([, x, y, r]) => Math.hypot(Number(x) - 256, Number(y) - 256) + Number(r));
    expect(dots).toHaveLength(30);
    expect(Math.max(...dots)).toBeLessThanOrEqual(512 * 0.4);
  });

  it("serves the icons", async () => {
    const svg = await exports.default.fetch(`${ORIGIN}/icon.svg`);
    expect(svg.headers.get("content-type")).toBe("image/svg+xml");
    for (const [path, size] of [["/icon-180.png", 180], ["/icon-512.png", 512]] as const) {
      const res = await exports.default.fetch(`${ORIGIN}${path}`);
      expect(res.headers.get("content-type")).toBe("image/png");
      const bytes = new DataView(await res.arrayBuffer());
      expect(bytes.getUint32(16)).toBe(size);
      expect(bytes.getUint32(20)).toBe(size);
    }
  });
});
