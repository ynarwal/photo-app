import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("storage bindings", () => {
  it("can query the database", async () => {
    const row = await env.DB.prepare("SELECT 1 AS one").first<{ one: number }>();

    expect(row?.one).toBe(1);
  });

  it("can write and read a photo object", async () => {
    await env.PHOTOS.put("probe.txt", "hello");
    const object = await env.PHOTOS.get("probe.txt");

    expect(await object?.text()).toBe("hello");
  });
});
