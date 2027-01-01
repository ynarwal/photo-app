import { createHash, randomBytes, randomUUID } from "node:crypto";
import { expect, type Locator, type Page } from "./test";
import { runSql, type TestServer } from "./worker";

// A host working down the photos on their Share page. Each e2e/phone-*-review.spec.ts runs these steps on its own device.

export type Listed = { guest: string; id: string };
type Wanted = { waiting?: number; flagged?: number[]; reported?: number };

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
// Just after the list moves, a tap is taken for the end of a double tap.
const LOOK_MS = 500;

const guestNames = (prefix: string, count: number): Listed[] => Array.from({ length: count }, (_, i) => ({ guest: `${prefix} ${String(i + 1).padStart(2, "0")}`, id: randomUUID() }));

export type ReviewPage = { waiting: Listed[]; reported: Listed[]; isApproved: (guest: string) => boolean | null };

export async function openReview(page: Page, server: TestServer, { waiting = 0, flagged = [], reported = 0 }: Wanted): Promise<ReviewPage> {
  const token = randomBytes(16).toString("hex");
  const email = `${token}@example.com`;
  const session = randomBytes(32).toString("hex");
  const event = `(SELECT id FROM events WHERE share_token = '${token}')`;
  const lists = { waiting: guestNames("Guest", waiting), reported: guestNames("Shown", reported) };
  runSql(
    [
      `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(session).digest("hex")}', '${email}', ${Date.now() + 3600_000})`,
      `INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, approval_required) VALUES ('${email}', 'Review party', date('now'), '${token}', ${Date.now()}, 'guests_25', 1)`,
      ...lists.waiting.map(({ guest, id }, i) => `INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved, flag) VALUES ('${id}', ${event}, '${guest}', 'image/png', ${1000 + i}, 0, ${flagged.includes(i + 1) ? "'nudity'" : "NULL"})`),
      ...lists.reported.flatMap(({ guest, id }, i) => [
        `INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('${id}', ${event}, '${guest}', 'image/png', ${500 + i})`,
        `INSERT INTO photo_reports (photo_id, guest_id, created_at) VALUES ('${id}', 'guest-1', ${500 + i})`,
      ]),
    ].join(";"),
    server.index,
  );
  const [found] = JSON.parse(runSql(`SELECT ${event} AS id`, server.index)) as { results: { id: number }[] }[];
  await page.context().addCookies([{ name: "session", value: session, url: server.url }]);
  await page.route("**/photos/*/{thumb,display}*", (route) => route.fulfill({ status: 200, contentType: "image/png", body: PNG }));
  await page.clock.install();
  await page.goto(`${server.url}/host/events/${found!.results[0]!.id}`);
  return {
    ...lists,
    isApproved(guest) {
      const id = [...lists.waiting, ...lists.reported].find((one) => one.guest === guest)!.id;
      const [photo] = JSON.parse(runSql(`SELECT approved FROM photos WHERE id = '${id}'`, server.index)) as { results: { approved: number }[] }[];
      const row = photo!.results[0];
      return row ? row.approved === 1 : null;
    },
  };
}

export const approveButton = (page: Page, guest: string): Locator => page.getByRole("button", { name: `Approve photo by ${guest}`, exact: true });
export const rowOf = (page: Page, guest: string): Locator => page.locator(".pending-photo", { hasText: guest });

export async function look(page: Page): Promise<void> {
  await page.clock.fastForward(LOOK_MS);
}

export function countReloads(page: Page): () => number {
  let reloads = 0;
  page.on("framenavigated", () => reloads++);
  return () => reloads;
}

const topOf = (row: Locator): Promise<number> => row.evaluate((el) => el.getBoundingClientRect().top);

export async function approvesDownTheList(page: Page, server: TestServer): Promise<void> {
  const FIRST = 11;
  const { waiting, isApproved } = await openReview(page, server, { waiting: 20, flagged: [12] });
  const guests = waiting.map(({ guest }) => guest);
  const reloads = countReloads(page);
  await expect(page.getByRole("heading", { name: "To review (20)" })).toBeVisible();
  await rowOf(page, guests[FIRST - 1]!).evaluate((el) => el.scrollIntoView({ block: "center" }));
  const scrolled = await page.evaluate(() => scrollY);
  expect(scrolled).toBeGreaterThan(500);
  const top = await topOf(rowOf(page, guests[FIRST - 1]!));

  for (const at of [0, 1, 2, 3]) {
    const guest = guests[FIRST - 1 + at]!;
    const next = guests[FIRST + at]!;
    await approveButton(page, guest).tap();
    await expect(rowOf(page, guest)).toHaveCount(0);
    await expect(page.getByRole("img", { name: at === 0 ? "1 photo" : `${at + 1} photos`, exact: true })).toHaveCount(1);
    await expect(page.locator("#toast-message")).toHaveText("Approved");
    await expect(approveButton(page, next)).toBeFocused();
    await look(page);
    expect(Math.abs((await topOf(rowOf(page, next))) - top), `where ${next} is`).toBeLessThan(2);
    expect(isApproved(guest)).toBe(true);
    expect(isApproved(next)).toBe(false);
  }
  await expect(page.getByRole("heading", { name: "To review (16)" })).toHaveCount(1);
  await expect(page.getByText("Approve all leaves out photos")).toHaveCount(0);
  expect(reloads()).toBe(0);
}

// Where the finger comes down, without waiting for the button to be ready.
async function tapAt(page: Page, button: Locator): Promise<void> {
  const box = (await button.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

// From here the page's time moves only when a test says so.
async function stopClock(page: Page): Promise<void> {
  await page.clock.pauseAt(Date.now() + 60_000);
}

export async function onlyMovedPhotosWait(page: Page, server: TestServer): Promise<void> {
  const REPLY_MS = 300;
  const { isApproved } = await openReview(page, server, { waiting: 8 });
  await rowOf(page, "Guest 03").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await stopClock(page);
  await page.route("**/approve", async (route) => {
    await page.clock.runFor(REPLY_MS);
    await route.continue();
  });

  // The fade runs on real time, not the page's stopped clock, so a slow runner can miss it; note each one as it starts.
  await page.evaluate(() => {
    const started = new WeakMap<EventTarget, string[]>();
    Object.assign(globalThis, { fadesStarted: started });
    document.addEventListener("animationstart", (e) => started.set(e.target!, [...(started.get(e.target!) ?? []), e.animationName]), { capture: true });
  });
  const startedFades = (button: Locator) => button.evaluate((el) => (globalThis as unknown as { fadesStarted: WeakMap<EventTarget, string[]> }).fadesStarted.get(el) ?? []);
  await tapAt(page, approveButton(page, "Guest 04"));
  await expect(rowOf(page, "Guest 04")).toHaveCount(0);
  const moved = approveButton(page, "Guest 05");
  const fades = (button: Locator) => button.evaluate((el) => el.getAnimations().map((animation) => (animation as CSSAnimation).animationName));
  await expect.poll(() => startedFades(moved)).toContain("settle");
  expect(await startedFades(approveButton(page, "Guest 02"))).not.toContain("settle");
  expect(await startedFades(page.getByRole("button", { name: "View photo by Guest 05" }))).not.toContain("settle");
  await page.clock.runFor(200);
  await tapAt(page, moved);
  await page.clock.runFor(50);
  expect(await fades(moved)).not.toContain("settle");
  await expect(moved).toBeEnabled();
  expect(isApproved("Guest 05")).toBe(false);
  await tapAt(page, moved);
  await expect(rowOf(page, "Guest 05")).toHaveCount(0);

  await tapAt(page, approveButton(page, "Guest 02"));
  await expect(rowOf(page, "Guest 02")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "To review (5)" })).toHaveCount(1);
  expect([isApproved("Guest 03"), isApproved("Guest 06")]).toEqual([false, false]);
}

export async function firstApprovalOffersTheCover(page: Page, server: TestServer): Promise<void> {
  await openReview(page, server, { waiting: 2 });
  await expect(page.locator(".last-photo")).toHaveCount(0);
  await expect(page.locator("#cover-change-hero")).toHaveCount(0);
  const reloads = countReloads(page);
  await approveButton(page, "Guest 01").click();
  await expect(page.locator(".appbar .last-photo")).toBeVisible();
  await expect(approveButton(page, "Guest 02")).toBeFocused();
  await page.getByRole("button", { name: "Add a cover photo" }).click();
  const sheet = page.getByRole("dialog", { name: "Cover photo" });
  await expect(sheet.locator(".tile")).toHaveCount(1);
  await sheet.locator(".tile").click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: "Change the cover photo" })).toBeVisible();
  expect(reloads()).toBe(0);
}
