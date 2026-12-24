import { env } from "cloudflare:test";
import { expect, it } from "vitest";
import { reviewLists, reviewListsStatement } from "../src/features/photo-review/queries";
import { PHOTOS, largeEvent } from "./large-event";
import { requestCountingRows } from "./rows-read";

async function firstWaits(id: number): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("UPDATE photos SET approved = 0 WHERE id IN (?, ?)").bind(`${id}-3`, `${id}-9`),
    env.DB.prepare("UPDATE photos SET held = 1 WHERE id = ?").bind(`${id}-12`),
    env.DB.prepare("INSERT INTO photo_reports (photo_id, guest_id, created_at) VALUES (?1, 'a', 1), (?1, 'b', 2), (?2, 'a', 3)").bind(`${id}-20`, `${id}-7`),
    env.DB.prepare("INSERT INTO photo_reports (photo_id, guest_id, created_at, resolved_at) VALUES (?, 'a', 1, 2)").bind(`${id}-30`),
  ]);
}

it("finds the photos waiting for the host without reading the whole event", async () => {
  const other = await largeEvent();
  await firstWaits(other.id);
  const { id } = await largeEvent();
  await firstWaits(id);
  const result = await reviewListsStatement(env, id).all();
  const lists = reviewLists(result);
  expect(lists.pending.map((photo) => photo.id)).toEqual([`${id}-9`, `${id}-3`]);
  expect(lists.held.map((photo) => photo.id)).toEqual([`${id}-12`]);
  expect(lists.reported.map((photo) => [photo.id, photo.reports])).toEqual([[`${id}-20`, 2], [`${id}-7`, 1]]);
  expect(result.meta.rows_read).toBeLessThan(100);
});

it("opens the guest page with a few passes over the photos, not one for every count", async () => {
  const { id, token, guestCookie } = await largeEvent();
  const [uploaded, shared] = [`${id}-3`, `${id}-4`];
  await env.DB.batch([uploaded, shared].map((photo) => env.DB.prepare("INSERT INTO photo_uploaders (photo_id, guest_id) VALUES (?, '00000003-0000-4000-8000-000000000000')").bind(photo)));
  const page = await requestCountingRows(`http://localhost:8787/e/${token}`, { cookie: guestCookie });
  expect(page.status).toBe(200);
  expect(page.body).toContain('<span id="me-count">51</span>');
  expect(page.rowsRead).toBeLessThan(PHOTOS * 7);
});

it("tells a guest whose photos are hidden that others added some", async () => {
  const { token } = await largeEvent("plan = 'guests_100', reveal_mode = 'never'");
  const page = await requestCountingRows(`http://localhost:8787/e/${token}`, { cookie: "guest_name=New" });
  expect(page.body).toContain('id="empty" class="to-shutter"');
});
