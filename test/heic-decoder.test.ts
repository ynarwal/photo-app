import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "d4".repeat(16);

describe("HEIC decoder for browsers that can't open HEIC", () => {
  it("is loaded on demand from the event page and served as a cached script", async () => {
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("h@example.com", "Heic", "2026-06-01", TOKEN, Date.now())
      .run();
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: { cookie: "guest_name=Cleo" } })).text();
    const url = /import\("(\/assets\/heic\.[0-9a-f]+\.js)"\)/.exec(page)?.[1];
    expect(url).toBeDefined();
    expect(page).not.toContain(`src="${url}"`);
    expect(page).toContain('file.type === "" && !isHeic(file)');

    const script = await exports.default.fetch(`${ORIGIN}${url}`);
    expect(script.status).toBe(200);
    expect(script.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(await script.text()).toContain("decodeHeic");
  });
});
