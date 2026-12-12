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
  await joinAs(page, `Wanda ${RUN}`);

  await context.clearCookies();
  await page.goto(`/e/${second}`);
  await page.getByRole("button", { name: "Add photos" }).click();
  const input = page.locator("#name-sheet").getByLabel("Your name");
  await expect(input).toHaveValue(`Wanda ${RUN}`);
  await input.fill(`Wendy ${RUN}`);
  await expect(input).toHaveValue(`Wendy ${RUN}`);
});
