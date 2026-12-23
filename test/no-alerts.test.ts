import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("guest page has no alert, confirm or prompt calls and has a toast", async () => {
  const token = "d1".repeat(16);
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("t@example.com", "Toast", "2026-08-01", token, Date.now())
    .run();
  const res = await exports.default.fetch(`https://example.com/e/${token}`, { headers: { cookie: "guest_name=Zoe" } });
  const html = await res.text();
  const guestUrl = /src="(\/assets\/guest\.[0-9a-f]+\.js)"/.exec(html)![1]!;
  const script = await (await exports.default.fetch(`https://example.com${guestUrl}`)).text();
  expect(html).not.toMatch(/\b(alert|confirm|prompt)\(/);
  expect(script).not.toMatch(/\b(alert|confirm|prompt)\(/);
  expect(html).toContain('id="toast" popover="manual"><p id="toast-message" role="status">');
  expect(script).toContain("showPopover()");
});
