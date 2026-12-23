import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const CREATE = "/login?next=/host/new";

test.use({ viewport: { width: 375, height: 740 } });

test("the name shows on the sign as it is typed, and is waiting on the new event form after signing in", async ({ page, context }) => {
  const posted: string[] = [];
  await page.route("**/login", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    posted.push(route.request().postData() ?? "");
    return route.fulfill({ status: 200, contentType: "text/html", body: "<h1>Check your email</h1>" });
  });
  await page.goto("/host/new");
  await expect(page.getByRole("heading", { name: "Create your event" })).toBeVisible();
  const sign = page.locator(".sign b");
  const name = page.getByLabel("What’s it called?");
  await expect(sign).toHaveText("Your event");
  await name.fill("Granny’s <b>90th</b>");
  await expect(sign).toHaveText("Granny’s <b>90th</b>");
  await name.fill("");
  await expect(sign).toHaveText("Your event");
  await name.fill("Granny’s 90th");
  await page.getByLabel("Email").fill(`create-${RUN}@example.com`);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  expect(posted).toHaveLength(1);
  expect([...new URLSearchParams(posted[0]).keys()].sort()).toEqual(["email", "next"]);
  expect(posted[0]).not.toContain("Granny");

  await page.goto(CREATE);
  await expect(name).toHaveValue("Granny’s 90th");
  await expect(sign).toHaveText("Granny’s 90th");

  const token = randomBytes(32).toString("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', 'create-${RUN}@example.com', ${Date.now() + 3600_000})`);
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  await page.goto("/host/new");
  await expect(page.getByLabel("Event name")).toHaveValue("Granny’s 90th");
});

test("the email is required, and the name is not", async ({ page }) => {
  await page.goto(CREATE);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByLabel("Email")).toBeFocused();
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(await page.getByLabel("What’s it called?").evaluate((field: HTMLInputElement) => field.checkValidity())).toBe(true);
});

for (const [width, height] of [[320, 740], [375, 740], [740, 360], [1280, 800]] as const) {
  test(`the sign, with a long name on it, stays whole at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(CREATE);
    await page.getByLabel("What’s it called?").fill("The Great Annual Harbour Street Summer Party and Barbecue 2027");
    const table = (await page.locator(".table").boundingBox())!;
    const sign = (await page.locator(".sign").boundingBox())!;
    expect(sign.y).toBeGreaterThanOrEqual(table.y);
    expect(sign.y + sign.height).toBeLessThanOrEqual(table.y + table.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the page asks only for the email", async ({ page }) => {
    await page.goto(CREATE);
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("What’s it called?")).toBeHidden();
    await expect(page.getByText("See your name on the sign")).toBeHidden();
    await expect(page.locator(".sign b")).toHaveText("Your event");
  });
});
