import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { formatReport, runRehearsal } from "../scripts/rehearsal";

const SITE = "https://example.com";
const TOKEN = "7".repeat(32);
const worker = (request: Request) => exports.default.fetch(request);

async function addEvent() {
  await env.DB.prepare("INSERT OR IGNORE INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("h@example.com", "Rehearsal", "2026-06-01", TOKEN, Date.now())
    .run();
}

const small = { site: SITE, eventLink: `${SITE}/e/${TOKEN}`, guests: 3, photosPerGuest: 2, durationMs: 0 };

describe("rehearsal script", () => {
  it("reports total, failed and slow counts in small mode", async () => {
    await addEvent();
    const report = await runRehearsal(small, worker);
    expect(report).toMatchObject({ total: 9, failed: 0, slow: 0 });
    const text = formatReport(report);
    expect(text).toContain("Total requests: 9");
    expect(text).toContain("Failed requests: 0");
    expect(text).toContain("Slow requests (over 3000 ms): 0");
  });

  it("times 20 guests loading the page and its thumbnails after the uploads", async () => {
    await addEvent();
    const thumbRequests: string[] = [];
    const watching = (request: Request) => {
      if (request.url.endsWith("/thumb")) thumbRequests.push(request.url);
      return worker(request);
    };
    const report = await runRehearsal(small, watching);
    const photos = await env.DB.prepare("SELECT COUNT(*) AS n FROM photos p JOIN events e ON e.id = p.event_id WHERE e.share_token = ?")
      .bind(TOKEN)
      .first<{ n: number }>();
    expect(photos?.n).toBeGreaterThan(0);
    expect(thumbRequests.length).toBe(20 * Math.min(photos?.n ?? 0, 60));
    expect(report.grid).toMatchObject({ viewers: 20, thumbs: thumbRequests.length, failed: 0 });
    expect(report.grid.p95Ms).toBeGreaterThanOrEqual(report.grid.p50Ms);
    const text = formatReport(report);
    expect(text).toMatch(/Grid load \(page \+ first 60 thumbnails, 20 guests\): p50 \d+ ms, p95 \d+ ms, 0 failed/);
  });

  it("counts failed and slow requests", async () => {
    await addEvent();
    const flaky = async (request: Request) => {
      if (request.method !== "POST") return worker(request);
      await new Promise((resolve) => setTimeout(resolve, 1200));
      return new Response("no", { status: 500 });
    };
    const report = await runRehearsal({ ...small, slowMs: 1000 }, flaky);
    expect(report).toMatchObject({ total: 9, failed: 6, slow: 6 });
  });

  it("refuses a link that is not an event link", async () => {
    await expect(runRehearsal({ ...small, eventLink: SITE }, worker)).rejects.toThrow("event link");
  });
});
