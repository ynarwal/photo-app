import { env } from "cloudflare:test";
import { expect, it } from "vitest";

it("counts a guest's recent uploads through the photos_event_guest index", async () => {
  const { results } = await env.DB.prepare(
    "EXPLAIN QUERY PLAN SELECT COUNT(*) AS n FROM photos WHERE event_id = ? AND guest_id = ? AND created_at > ?",
  )
    .bind("event", "guest", 0)
    .all<{ detail: string }>();
  const plan = results.map((row) => row.detail).join("\n");
  expect(plan).toContain("photos_event_guest");
});
