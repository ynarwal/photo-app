import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "d5".repeat(16);

it("the event page points at a cached module worker that makes the photo copies", async () => {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("h@example.com", "Worker", "2026-06-01", TOKEN, Date.now())
    .run();
  const page = await (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: { cookie: "guest_name=Cleo" } })).text();
  const url = /data-prepare-worker-url="(\/assets\/prepare-worker\.[0-9a-f]+\.js)"/.exec(page)?.[1];
  expect(url).toBeDefined();

  const script = await exports.default.fetch(`${ORIGIN}${url}`);
  expect(script.status).toBe(200);
  expect(script.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  expect(await script.text()).toContain("convertToBlob");
});
