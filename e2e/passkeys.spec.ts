import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

test.use({ viewport: { width: 360, height: 740 } });

async function signInByCookie(page: Page, email: string): Promise<void> {
  const token = randomBytes(32).toString("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', '${email}', ${Date.now() + 3600_000})`);
  await page.context().addCookies([{ name: "session", value: token, url: BASE_URL }]);
}

// Chrome's own stand-in for a phone's passkeys, which says yes to every fingerprint check.
async function addVirtualPhone(page: Page): Promise<void> {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("WebAuthn.enable");
  await devtools.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
}

test("a host adds a passkey, signs in with it from the page and the pop-up, and removes it", async ({ page }) => {
  const email = `passkey-${RUN}@example.com`;
  await signInByCookie(page, email);
  await addVirtualPhone(page);
  await page.goto("/host");
  await page.getByRole("button", { name: "Passkeys" }).click();
  const sheet = page.getByRole("dialog", { name: "Passkeys" });
  await sheet.getByRole("button", { name: "Add a passkey" }).click();
  await expect(page.locator(".passkey-list li")).toHaveCount(1);

  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  await page.waitForURL(/\/host$/);
  await expect(page.locator(".who")).toHaveText(email);

  await page.context().clearCookies();
  await page.goto("/");
  await page.locator(".hero-create").getByRole("link", { name: "Create an event" }).click();
  await page.getByRole("dialog", { name: "Sign in" }).getByRole("button", { name: "Sign in with a passkey" }).click();
  await page.waitForURL(/\/host\/new$/);

  await page.goto("/host");
  await page.getByRole("button", { name: "Passkeys" }).click();
  await sheet.getByRole("button", { name: /^Remove the passkey/ }).click();
  await page.getByRole("dialog", { name: "Remove this passkey?" }).getByRole("button", { name: "Remove passkey" }).click();
  await expect(page.locator(".passkey-list li")).toHaveCount(0);

  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(page.getByRole("alert")).toContainText("Sign in with your email instead.");
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeEnabled();
});
