import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("a stored hostname", () => {
  it("must be lowercase with no trailing dot, as a request's hostname is read", async () => {
    const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Initech', 0) RETURNING id").first<{ id: number }>();
    const add = env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?, ?, 0)");
    await expect(add.bind("Photos.Initech.test", site!.id).run()).rejects.toThrow(/CHECK constraint failed/);
    await expect(add.bind("photos.initech.test.", site!.id).run()).rejects.toThrow(/CHECK constraint failed/);
    await add.bind("photos.initech.test", site!.id).run();
    expect(await env.DB.prepare("SELECT hostname FROM site_hostnames WHERE site_id = ?").bind(site!.id).all()).toMatchObject({ results: [{ hostname: "photos.initech.test" }] });
  });
});
