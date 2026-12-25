import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { hostEvent } from "./host-event";
import { runSql } from "./worker";

test("an event's card opens its gallery, its settings icon the host page and Upgrade the sizes", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Garden party", settings: "plan = 'free'" });
  await host.goto("/host");
  const card = host.locator(".row-wrap");
  await expect(card.locator(".plan")).toHaveText("Free");

  const upgrade = card.getByRole("link", { name: "Upgrade Garden party" });
  await expect(upgrade).toHaveAttribute("href", `/host/events/${id}/upgrade`);
  await upgrade.click();
  await expect(host.locator("#upgrade-sheet")).toBeVisible();

  await host.goto("/host");
  await card.getByRole("link", { name: "Manage Garden party" }).click();
  await expect(host).toHaveURL(new RegExp(`/host/events/${id}$`));

  await host.goto("/host");
  await expect(card.getByText("Garden party")).toHaveCSS("text-decoration-line", "underline");
  await card.getByRole("link", { name: /^Garden party/ }).click();
  await expect(host).toHaveURL(new RegExp(`${path}$`));

  await host.goto("/host");
  const plan = (await card.locator(".plan").boundingBox())!;
  await host.mouse.click(plan.x + plan.width / 2, plan.y + plan.height / 2);
  await expect(host).toHaveURL(new RegExp(`${path}$`));
  await expect(host.getByRole("heading", { name: "Garden party" })).toBeVisible();
});

test("an expired event's card opens its host page and offers no upgrade", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Long gone", settings: `plan = 'free', expires_at = ${Date.now() - 1000}` });
  await host.goto("/host");
  const card = host.locator(".row-wrap");
  await expect(card.locator(".stamp")).toHaveText("Expired");
  await expect(card.getByRole("link", { name: /^Upgrade/ })).toHaveCount(0);
  await card.getByRole("link", { name: /^Long gone/ }).click();
  await expect(host).toHaveURL(new RegExp(`/host/events/${id}$`));
});

for (const [when, date] of [["upcoming", "2099-01-15"], ["past", "2020-01-15"]] as const) {
  test(`the buttons on the card of an event that is ${when} stay clear of its words, on small phones and in the wide layout`, async ({ browser }) => {
    const settings = `plan = 'guests_100', event_date = '${date}', expires_at = ${Date.now() + 5 * 86400_000}`;
    const { host, id } = await hostEvent(browser, { name: "The long awaited wedding of Alexandra and Maximilian", photos: 12, settings });
    runSql(`UPDATE photos SET approved = 0 WHERE event_id = ${id}`);
    for (const width of [320, 360, 375, 768, 1280]) {
      await host.setViewportSize({ width, height: 740 });
      await host.goto("/host");
      const card = host.locator(".row-wrap");
      await expect(card.locator(".tags small")).toHaveText(["100-guest plan", "12 waiting", "5 days left"]);
      const layout = await card.evaluate((el) => {
        const edges = el.getBoundingClientRect();
        const buttons = [...el.querySelectorAll(".manage, .upgrade")].map((button) => button.getBoundingClientRect()).filter((box) => box.width > 0);
        const wordBoxes = [...el.querySelectorAll("strong, .text > small, .tags small")].flatMap((words) => {
          const range = document.createRange();
          range.selectNodeContents(words);
          return [...range.getClientRects()].map((box) => ({ words: words.textContent, box }));
        });
        const overlap = (a: DOMRect, b: DOMRect) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
        return {
          covered: wordBoxes.filter(({ box }) => buttons.some((button) => overlap(button, box))).map(({ words }) => words),
          outside: wordBoxes.filter(({ box }) => box.right > edges.right || box.bottom > edges.bottom).map(({ words }) => words),
          buttonsOverlap: buttons.length === 2 && overlap(buttons[0]!, buttons[1]!),
          buttonCount: buttons.length,
          smallestSide: Math.min(...buttons.flatMap((button) => [button.width, button.height])),
        };
      });
      const hidesUpgrade = when === "past" && width < 600;
      expect(layout, `at ${width}px`).toMatchObject({ covered: [], outside: [], buttonsOverlap: false, buttonCount: hidesUpgrade ? 1 : 2 });
      expect(layout.smallestSide, `at ${width}px`).toBeGreaterThanOrEqual(44);
    }
  });
}
