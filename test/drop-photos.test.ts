import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { addsPastedPhotos, dragAction } from "../src/features/event-page/client/_drop-photos";

const TOKEN = "d7".repeat(16);

it("adds files dragged in from outside the page", () => {
  expect(dragAction({ types: ["Files"], startedHere: false, canAdd: true })).toBe("add");
});

it("ignores dragged text and a photo dragged from the page itself", () => {
  expect(dragAction({ types: ["text/plain"], startedHere: false, canAdd: true })).toBe("ignore");
  expect(dragAction({ types: ["text/uri-list", "Files"], startedHere: true, canAdd: true })).toBe("ignore");
});

it("adds nothing where the guest can't add photos, and keeps the page open", () => {
  expect(dragAction({ types: ["Files"], startedHere: false, canAdd: false })).toBe("block");
  expect(addsPastedPhotos({ fileCount: 1, isInField: false, canAdd: false })).toBe(false);
});

it("adds pasted photos, but leaves pasted text and pastes into a field to the browser", () => {
  expect(addsPastedPhotos({ fileCount: 2, isInField: false, canAdd: true })).toBe(true);
  expect(addsPastedPhotos({ fileCount: 0, isInField: false, canAdd: true })).toBe(false);
  expect(addsPastedPhotos({ fileCount: 1, isInField: true, canAdd: true })).toBe(false);
});

it("keeps the drop message on the guest page, hidden until photos are dragged over it", async () => {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('drop@example.com', 'Drop', '2026-06-01', ?, ?)")
    .bind(TOKEN, Date.now())
    .run();
  const page = await (await exports.default.fetch(`https://example.com/e/${TOKEN}`, { headers: { cookie: "guest_name=Zoe" } })).text();
  expect(page).toMatch(/<p id="drop-hint" role="status" hidden(="")?>\s*Drop to add your photos and videos\s*<\/p>/);
});
