import { env } from "cloudflare:test";
import { expect, it } from "vitest";

it("looks up a guest's photos through the photo_uploaders_guest index", async () => {
  const { results } = await env.DB.prepare(
    "EXPLAIN QUERY PLAN SELECT id FROM photos WHERE id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?)",
  )
    .bind("guest")
    .all<{ detail: string }>();
  const plan = results.map((row) => row.detail).join("\n");
  expect(plan).toContain("photo_uploaders_guest");
});
