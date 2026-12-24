import { randomUUID } from "node:crypto";
import { hostEvent } from "./host-event";
import { expect, test, type Locator, type Page } from "./test";
import { BASE_URL, runSql } from "./worker";

const SMALLEST_PHONE = { width: 320, height: 640 };
const LARGEST_TEXT = "html, body { -webkit-text-size-adjust: 200% !important; text-size-adjust: 200% !important; }";

test.use({ viewport: SMALLEST_PHONE, isMobile: true, hasTouch: true });

const boxOf = async (part: Locator) => (await part.boundingBox())!;

async function useLargestText(page: Page): Promise<void> {
  await page.addStyleTag({ content: LARGEST_TEXT });
  await page.evaluate(() => document.fonts.ready);
}

test("with the largest text, Menu stays on the smallest phone's screen", async ({ page }) => {
  for (const path of ["/", "/pricing", "/gift", "/organisers"]) {
    await page.goto(path);
    const menu = page.locator(".menu-open");
    const usual = await boxOf(menu);
    await useLargestText(page);
    await expect.poll(async () => (await boxOf(menu)).width).toBeGreaterThan(usual.width * 1.3);
    const [name, button] = [await boxOf(page.locator(".brand .wordmark")), await boxOf(menu)];
    expect(button.x, path).toBeGreaterThanOrEqual(name.x + name.width);
    expect(button.x + button.width, path).toBeLessThanOrEqual(SMALLEST_PHONE.width);
  }
});

test("with the largest text, Sign out keeps clear of the app's name on the host's home", async ({ browser }) => {
  const { host } = await hostEvent(browser, { name: "Large home", viewport: SMALLEST_PHONE });
  await host.goto("/host");
  await useLargestText(host);
  const signOut = host.getByRole("button", { name: "Sign out" });
  const [name, button] = [await boxOf(host.locator(".appbar .wordmark")), await boxOf(signOut)];
  expect(button.x).toBeGreaterThanOrEqual(name.x + name.width);
  expect(button.x + button.width).toBeLessThanOrEqual(SMALLEST_PHONE.width);
});

test("with the largest text, a guest's photo count stays inside its badge and off their initial", async ({ browser, page }) => {
  const { id, path } = await hostEvent(browser, { name: "Large badge" });
  const guest = randomUUID();
  for (let i = 0; i < 12; i++) runSql(`INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at) VALUES ('${randomUUID()}', ${id}, 'Cleo', '${guest}', 'image/jpeg', ${1000 + i})`);
  await page.context().addCookies([
    { name: "guest_name", value: "Cleo", url: BASE_URL },
    { name: `guest_id_${path.replace("/e/", "")}`, value: guest, url: `${BASE_URL}${path}` },
  ]);
  await page.goto(path);
  const badge = page.locator("#me-count");
  await expect(badge).toHaveText("12");
  await useLargestText(page);
  const parts = await page.evaluate(() => {
    const wordsIn = (id: string) => {
      const range = document.createRange();
      range.selectNodeContents(document.getElementById(id)!);
      const { left, right, top, bottom } = range.getBoundingClientRect();
      return { left, right, top, bottom };
    };
    const { left, right, top, bottom } = document.getElementById("me-count")!.getBoundingClientRect();
    return { initial: wordsIn("me-initial"), count: wordsIn("me-count"), badge: { left, right, top, bottom } };
  });
  expect(parts.count.left).toBeGreaterThanOrEqual(parts.initial.right);
  expect(parts.count.left).toBeGreaterThanOrEqual(parts.badge.left);
  expect(parts.count.right).toBeLessThanOrEqual(parts.badge.right);
  expect(parts.count.top).toBeGreaterThanOrEqual(parts.badge.top);
  expect(parts.count.bottom).toBeLessThanOrEqual(parts.badge.bottom);
});
