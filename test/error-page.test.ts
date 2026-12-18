import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "cloudflare:test";
import worker from "../src/index";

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

    const response = await worker.fetch(new Request(`https://example.com/e/${TOKEN}`), brokenEnv, ctx);

    expect(response.status).toBe(500);
    expect(response.headers.get("content-type")).toContain("text/html");
    const page = await response.text();
    expect(page).toContain("Something went wrong");
    expect(page).toContain("Try again in a moment");
    expect(page).toContain("Reload</button>");
    expect(page).toContain('<header class="band"><a class="wordmark" href="/">everyone<span class="wm-dot">.</span>camera</a></header>');
    expect(page).not.toContain("database is down");
    expect(response.headers.get("content-security-policy")).toContain("script-src-attr 'unsafe-hashes' 'sha256-");
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0]![0]);
    expect(line).toBe("500 GET /e/:token: database is down");
    expect(line).not.toContain(TOKEN);
  });
});
