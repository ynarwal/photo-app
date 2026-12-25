import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "./test";
import { joinAs } from "./join";
import { BASE_URL, distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const SENT = "Sent. The host approves each photo before anyone else sees it.";
const WAITING = "The host hasn’t approved this yet. Only you can see it for now.";

test.use({ viewport: { width: 375, height: 667 } });

function makeEvent(name: string, approval: boolean): { token: string; hostEmail: string } {
  const token = randomBytes(16).toString("hex");
  const hostEmail = `${name}-${RUN}@example.com`;
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, approval_required) VALUES ('${hostEmail}', '${name} ${RUN}', '2027-01-15', '${token}', ${Date.now()}, 'guests_25', ${approval ? 1 : 0})`,
  );
  return { token, hostEmail };
}

test("a guest is told their photo waits for the host, until the host approves it", async ({ page, browser }) => {
  const { token, hostEmail } = makeEvent("waiting", true);

  await page.clock.install();
  await page.goto(`/e/${token}`);
  await joinAs(page, `Fay ${RUN}`);
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  const message = page.locator("#toast");
  await expect(message).toHaveText(SENT);
  await page.clock.fastForward(30_000);
  await expect(message).toBeVisible();
  await expect(message).toHaveText(SENT);

  await page.locator("#grid button.open").click();
  const viewer = page.locator("#viewer");
  await expect(viewer).toBeVisible();
  await expect(message).toBeHidden();
  await expect(viewer.getByText(WAITING)).toBeVisible();

  const session = randomBytes(32).toString("hex");
  const sessionHash = createHash("sha256").update(session).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${sessionHash}', '${hostEmail}', ${Date.now() + 3600_000})`);
  const hostContext = await browser.newContext();
  await hostContext.addCookies([{ name: "session", value: session, url: BASE_URL }]);
  const host = await hostContext.newPage();
  const eventId = JSON.parse(runSql(`SELECT id FROM events WHERE share_token = '${token}'`))[0].results[0].id;
  await host.goto(`/host/events/${eventId}`);
  await host.locator(".pending-photo").getByRole("button", { name: `Approve photo by Fay ${RUN}`, exact: true }).click();
  await expect(host.locator(".pending-photo")).toHaveCount(0);

  await page.goto(`/e/${token}`);
  await expect(page.getByRole("img", { name: "Waiting for the host" })).toHaveCount(0);
  await page.locator("#grid button.open").click();
  await expect(viewer).toBeVisible();
  await expect(page.locator("#who")).toHaveText(`Fay ${RUN}`);
  await expect(viewer.getByText(WAITING)).toBeHidden();
});

test("on an event without approval, the viewer says nothing about waiting", async ({ page }) => {
  const { token } = makeEvent("open", false);

  await page.goto(`/e/${token}`);
  await joinAs(page, `Gil ${RUN}`);
  await page.locator("#pick").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) }]);
  await expect(page.locator("#grid figure:not(.uploading)")).toHaveCount(1);
  await page.locator("#grid button.open").click();
  const viewer = page.locator("#viewer");
  await expect(viewer).toBeVisible();
  await expect(page.locator("#who")).toHaveText(`Gil ${RUN}`);
  await expect(viewer.getByText(WAITING)).toBeHidden();
});
