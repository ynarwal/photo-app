import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.use({ viewport: { width: 375, height: 667 } });

test("a guest's first upload shows a message that fades, and the second does not", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('first-${RUN}@example.com', 'First ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );

  await page.clock.install();
  await page.goto(`/e/${token}`);
  await joinAs(page, `Fay ${RUN}`);
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  const message = page.locator("#toast");
  await expect(message).toHaveText("You’re in the album. 1 of 1 photo.");
  await page.clock.fastForward(12_000);
  await expect(message).toBeHidden();

  await page.locator("#pick").setInputFiles([{ name: "b.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure")).toHaveCount(2);
  await expect(message).toBeHidden();
  await expect(message).toHaveText("");
});

test("on an event where the host approves photos first, the first upload says it waits for the host", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, approval_required) VALUES ('approve-first-${RUN}@example.com', 'Approve first ${RUN}', '2027-01-15', '${token}', ${Date.now()}, 1)`,
  );

  await page.goto(`/e/${token}`);
  await joinAs(page, `Fay ${RUN}`);
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.getByRole("img", { name: "Waiting for the host" })).toBeVisible();
  await expect(page.locator("#toast")).toHaveText("Sent. The host approves each photo before anyone else sees it.");
});

test("a guest whose first upload is several photos is told about all of them", async ({ page }) => {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('several-${RUN}@example.com', 'Several ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );
  await page.goto(`/e/${token}`);
  await joinAs(page, `Fay ${RUN}`);
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    const words = document.getElementById("toast-message")!;
    new MutationObserver(() => seen.push(words.textContent ?? "")).observe(words, { childList: true, characterData: true, subtree: true });
  });
  const files = ["a", "b", "c", "d"].map((name) => ({ name: `${name}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
  await page.locator("#pick").setInputFiles(files);
  await expect(page.locator("#toast")).toHaveText("You’re in the album. 4 of 4 photos.");
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen.filter((words) => words.startsWith("You’re in")));
  expect(seen).toEqual(["You’re in the album. 4 of 4 photos."]);
});
