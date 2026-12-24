import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import type { Plan } from "../src/core/event";

const ORIGIN = "https://example.com";
let eventCount = 0;

async function guestPage(plan: Plan): Promise<string> {
  const token = String(++eventCount).padStart(32, "c");
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('h@example.com', 'Clips', '2026-06-01', ?, ?, ?)").bind(token, Date.now(), plan).run();
  return (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Zoe" } })).text();
}

it("offers photos and videos on a paid event and one from before pricing, as the server takes them", async () => {
  for (const plan of ["guests_25", "before_pricing"] as const) {
    const page = await guestPage(plan);
    expect(page).toContain('id="pick" accept="image/*,video/*"');
    expect(page).toContain('data-clips="1" data-clip-max-bytes="104857600"');
    expect(page).toContain('aria-label="Add photos or videos"');
    expect(page).toContain("Drop to add your photos and videos");
  }
});

it("offers photos only on a free event", async () => {
  const page = await guestPage("free");
  expect(page).toContain('id="pick" accept="image/*"');
  expect(/<input[^>]*id="pick"[^>]*>/.exec(page)?.[0]).not.toContain("data-clip");
  expect(page).toContain('aria-label="Add photos"');
  expect(page).toMatch(/Drop to add your photos\s*</);
});

it("points at the clip worker without loading it, so a page with no video never downloads it", async () => {
  const page = await guestPage("guests_25");
  const url = /data-clip-worker-url="(\/assets\/clip-worker\.[0-9a-f]+\.js)"/.exec(page)?.[1];
  expect(url).toBeDefined();
  expect(page.split("/assets/clip-worker").length - 1).toBe(1);

  const loadedByPage = [...page.matchAll(/<script type="module" src="([^"]+)"/g)].map((match) => match[1]);
  for (const src of loadedByPage) {
    const code = await (await exports.default.fetch(`${ORIGIN}${src}`)).text();
    expect(code.includes("VideoEncoder"), src).toBe(false);
  }
  const worker = await exports.default.fetch(`${ORIGIN}${url}`);
  expect(worker.status).toBe(200);
  const workerCode = await worker.text();
  expect(workerCode).toContain("VideoEncoder");
  expect(workerCode).toContain("No picture came from the video in time.");
});
