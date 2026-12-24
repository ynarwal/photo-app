import { randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

test.use({ viewport: { width: 375, height: 667 } });

function makeEvent(label: string): string {
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('remember-${label}-${RUN}@example.com', 'Remember ${label} ${RUN}', '2027-01-15', '${token}', ${Date.now()})`,
  );
  return token;
}

test("a guest's name is pre-filled and editable at the next event", async ({ page, context }) => {
  const first = makeEvent("one");
  const second = makeEvent("two");

  await page.goto(`/e/${first}`);
  const nameKept = page.waitForResponse(`**/e/${first}/name`);
  await joinAs(page, `Wanda ${RUN}`);
  await nameKept;

  await context.clearCookies();
  await page.goto(`/e/${second}`);
  await page.getByRole("button", { name: "Add photos" }).click();
  const input = page.locator("#name-sheet").getByLabel("Your name");
  await expect(input).toHaveValue(`Wanda ${RUN}`);
  await input.fill(`Wendy ${RUN}`);
  await expect(input).toHaveValue(`Wendy ${RUN}`);
});

// Safari keeps a name saved by the page for 7 days and one sent by the server for as long as it asks. No browser here copies that limit, so this checks who sends the name.
test("the server sends back a guest's name as soon as they give or change it, without loading the page again", async ({ page }) => {
  const token = makeEvent("kept");
  await page.goto(`/e/${token}`);
  const pagesLoaded: string[] = [];
  // Chromium lists the redirect as a request without sending it, so only an answer counts.
  page.on("response", (response) => {
    if (new URL(response.url()).pathname === `/e/${token}`) pagesLoaded.push(response.url());
  });
  const nameSent = async () => (await (await page.waitForResponse(`**/e/${token}/name`)).headerValue("set-cookie")) ?? "";

  const first = nameSent();
  await joinAs(page, "Zoë; O’Hara");
  expect(await first).toContain(`guest_name=${encodeURIComponent("Zoë; O’Hara")}; Path=/; Max-Age=31536000`);

  await page.locator("#me").click();
  const changed = nameSent();
  await page.locator("#me-sheet").getByLabel("Your name").fill("Zoë");
  await page.getByRole("button", { name: "Save name" }).click();
  expect(await changed).toContain(`guest_name=${encodeURIComponent("Zoë")};`);
  await expect(page.locator("#toast-message")).toHaveText("Name saved");
  expect(pagesLoaded).toEqual([]);
});

test("a guest whose name can't be sent to the server carries on with it", async ({ page, context }) => {
  const token = makeEvent("unsent");
  await page.route("**/name", (route) => route.abort());
  await page.goto(`/e/${token}`);
  await joinAs(page, "Zoe");
  await expect(page.locator("#me")).toHaveAccessibleName("Change your name, now Zoe");
  expect((await context.cookies()).find((cookie) => cookie.name === "guest_name")?.value).toBe("Zoe");
});
