import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("#382 the guest page script does not use the removed menu sheet", async () => {
  const token = "8".repeat(32);
  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind("h@example.com", "Party", "2026-06-01", token, Date.now())
    .run();
  const response = await exports.default.fetch(`https://example.com/e/${token}`, { headers: { cookie: "guest_name=Zoe" } });
  const page = await response.text();
  expect(page).toContain("function setSelecting");
  expect(page).not.toContain("menuSheet");
});
