import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { BASE_URL, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("the host uploads to their own event without typing a name", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const email = `hostup-${RUN}@example.com`;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto("/host/new");
  await page.getByLabel("Event name").fill(`Host upload ${RUN}`);
  await page.getByLabel("Date").fill(TODAY);
  await page.getByRole("button", { name: "Create event" }).click();
  const link = await page.locator(".link").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await expect(page.locator("#me")).toHaveAttribute("aria-label", "Change your name, now Host");
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: PNG }]);
  await expect(page.locator("#grid .uploading, #grid button.open")).toHaveCount(1);
  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(page.locator(".uploading")).toHaveCount(0);
  await expect(page.locator("button.open")).toHaveAttribute("data-name", "Host");
  // The phone's own copy shows until the server's thumbnail loads, and a reload never has it.
  await expect(page.locator("button.open img.thumb")).toHaveClass(/\bloaded\b/);
  await expect(page.locator("button.open[data-phone-copy]")).toHaveCount(0);

  const added = await dataAttributes(page);
  expect(added.button["data-save-name"]).toBeTruthy();
  await page.reload();
  await expect(page.locator("button.open")).toHaveCount(1);
  expect(await dataAttributes(page)).toEqual(added);
});

async function dataAttributes(page: Page) {
  return page.locator("#grid figure").evaluate((figure) => {
    const pick = (el: Element) => Object.fromEntries([...el.attributes].filter((a) => a.name.startsWith("data-")).map((a) => [a.name, a.value]));
    return { figure: pick(figure), button: pick(figure.querySelector("button.open")!) };
  });
}
