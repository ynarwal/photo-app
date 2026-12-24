import { createHash, randomBytes } from "node:crypto";
import { expect, type Browser } from "./test";
import { runSql, type TestServer } from "./worker";

const SMALL_PHONE = { width: 360, height: 640 };

export async function createdMessageLeavesSharingClear(browser: Browser, server: TestServer) {
  const session = randomBytes(32).toString("hex");
  const email = `created-${randomBytes(4).toString("hex")}@example.com`;
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(session).digest("hex")}', '${email}', ${Date.now() + 3600_000})`, server.index);
  const context = await browser.newContext({ viewport: SMALL_PHONE });
  await context.addCookies([{ name: "session", value: session, url: server.url }]);
  const host = await context.newPage();
  await host.goto(`${server.url}/host/new`);
  await host.getByLabel("Event name").fill("Big day");
  await host.getByLabel("Date").fill("2027-03-01");
  await host.getByRole("button", { name: "Create event" }).click();

  const message = host.locator("#toast");
  await expect(message).toContainText("Event created. Share the link or print the kit.");
  await expect(message).toBeInViewport({ ratio: 1 });
  const messageTop = (await message.boundingBox())!.y;
  for (const action of [".copy", "#cards", "#show-qr"]) {
    const box = (await host.locator("#share").locator(action).boundingBox())!;
    expect(box.y + box.height, `${action} is clear of the message`).toBeLessThan(messageTop);
  }
  await host.locator("#show-qr").click();
  await expect(host.locator("#qr-sheet")).toBeVisible();
}
