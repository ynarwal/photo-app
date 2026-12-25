import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Locator, type Page } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test.use({ viewport: VIEWPORT });

test("guest name prompt focuses the name field and shows the button without scrolling", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'auth-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Auth party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);

  await page.goto(new URL(link).pathname);
  await page.getByRole("button", { name: "Add photos" }).click();
  const sheet = page.locator("#name-sheet");
  await expect(sheet.getByLabel("Your name")).toBeFocused();
  await expect(sheet.getByRole("button", { name: "Choose photos" })).toBeInViewport({ ratio: 1 });
});

test("the sign-in pop-up offers Send again after a 30 second countdown", async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  let sent = 0;
  await page.route("**/login", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    sent += 1;
    return route.fulfill({ status: 200, json: { ok: true, message: "We sent you a sign-in link." } });
  });
  await page.goto("/");
  await page.locator(".hero-create").getByRole("link", { name: "Create an event" }).click();
  const sheet = page.getByRole("dialog", { name: "Create your event" });
  await sheet.getByLabel("Email", { exact: true }).fill(`resend-${RUN}@example.com`);
  await sheet.getByRole("button", { name: "Email me a sign-in link" }).click();

  await expect(sheet.getByText(`We sent a link to resend-${RUN}@example.com`)).toBeVisible();
  const resend = sheet.locator("#signin-resend");
  await expect(resend).toBeDisabled();
  await expect(resend).toHaveText("Send again in 30s");
  await page.clock.runFor(10_000);
  await expect(resend).toHaveText("Send again in 20s");
  await page.clock.runFor(20_000);
  await expect(resend).toBeEnabled();
  await expect(resend).toHaveText("Send again");

  await resend.click();
  await expect.poll(() => sent).toBe(2);
  await expect(resend).toBeDisabled();
});

test("every form a host signs in with has larger text and lets the phone fill in the email", async ({ page }) => {
  const expectEasyEmail = async (form: Page | Locator) => {
    const email = form.getByLabel("Email", { exact: true });
    await expect(email).toHaveCSS("font-size", "18px");
    await expect(email).toHaveAttribute("autocomplete", "email");
    expect((await email.boundingBox())!.height).toBe(52);
  };
  await page.goto("/login");
  await expectEasyEmail(page);
  await page.goto("/login?next=/host/new");
  await expectEasyEmail(page);
  await expect(page.getByLabel("What’s it called?")).toHaveCSS("font-size", "18px");
  await page.goto("/");
  await page.locator(".hero-create").getByRole("link", { name: "Create an event" }).click();
  await expectEasyEmail(page.getByRole("dialog", { name: "Create your event" }));
});

test("the sign-in pop-up signs in with the code from the email", async ({ page }) => {
  const email = `code-${RUN}@example.com`;
  await page.route("**/login", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    return route.fulfill({ status: 200, json: { ok: true, message: "We sent you a sign-in link." } });
  });
  await page.goto("/");
  await page.locator(".hero-create").getByRole("link", { name: "Create an event" }).click();
  const sheet = page.getByRole("dialog", { name: "Create your event" });
  await sheet.getByLabel("Email", { exact: true }).fill(email);
  await sheet.getByRole("button", { name: "Email me a sign-in link" }).click();

  // The real answer to asking sets this cookie, and the code only works in the browser that holds it.
  const browserId = randomBytes(32).toString("hex");
  const browserHash = createHash("sha256").update(browserId).digest("hex");
  await page.context().addCookies([{ name: "sign_in_browser", value: browserId, url: `${BASE_URL}/login` }]);
  runSql(`INSERT INTO login_tokens (token_hash, email, expires_at, code, browser_hash) VALUES ('code-${RUN}', '${email}', ${Date.now() + 600_000}, '123456', '${browserHash}')`);
  const codeField = sheet.getByLabel("Or type the 6-digit code from the email");
  await codeField.fill("000000");
  await sheet.getByRole("button", { name: "Sign in with code" }).click();
  await expect(sheet.getByRole("alert").filter({ hasText: "didn’t work" })).toBeVisible();

  await codeField.fill("123456");
  await sheet.getByRole("button", { name: "Sign in with code" }).click();
  await expect(page).toHaveURL(/\/host\/new$/);
});

test("tapping twice in the sign-in pop-up asks for one email, and tries the code once", async ({ page }) => {
  const sent: string[] = [];
  const answerSlowly = (path: string, answer: object) =>
    page.route(path, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      sent.push(new URL(route.request().url()).pathname);
      await new Promise((resolve) => setTimeout(resolve, 500));
      return route.fulfill({ status: 200, json: answer });
    });
  await answerSlowly("**/login", { ok: true, message: "We sent you a sign-in link." });
  await answerSlowly("**/login/code", { ok: false, message: "That code didn’t work." });
  await page.goto("/");
  await page.locator(".hero-create").getByRole("link", { name: "Create an event" }).click();
  const sheet = page.getByRole("dialog", { name: "Create your event" });
  await sheet.getByLabel("Email", { exact: true }).fill(`twice-${RUN}@example.com`);
  const ask = sheet.getByRole("button", { name: "Email me a sign-in link" });
  await ask.dblclick();
  await expect(sheet.getByText("Check your email")).toBeVisible();
  expect(sent).toEqual(["/login"]);

  await sheet.getByLabel("Or type the 6-digit code from the email").fill("000000");
  const useCode = sheet.getByRole("button", { name: "Sign in with code" });
  await useCode.dblclick();
  await expect(sheet.getByText("That code didn’t work.")).toBeVisible();
  expect(sent).toEqual(["/login", "/login/code"]);
  await useCode.click();
  await expect.poll(() => sent.length).toBe(3);

  await sheet.getByRole("button", { name: "Use a different email" }).click();
  await expect(ask).toBeEnabled();
});

test("the sign-in pop-up says why it asks for an email", async ({ page }) => {
  await page.goto("/");
  await page.locator(".hero-create").getByRole("link", { name: "Create an event" }).click();
  const sheet = page.getByRole("dialog", { name: "Create your event" });
  await expect(sheet.getByText("We’ll email you a link to sign in. No password, no newsletter.")).toBeVisible();
});

test("the sample event's sign-in pop-up shows the address that was typed, and gives it back to correct", async ({ page }) => {
  const typed = `margaret-${RUN}+<b>@gmial.com`;
  await page.route("**/login", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    return route.fulfill({ status: 200, json: { ok: true, message: "We sent you a sign-in link." } });
  });
  await page.goto("/demo");
  const url = page.url();
  await page.locator('a[href^="/login"]').first().click();
  const sheet = page.locator("#signin-sheet");
  await sheet.locator("#signin-form input[type=email]").evaluate((input: HTMLInputElement, value) => {
    input.type = "text";
    input.value = value;
  }, typed);
  await sheet.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(sheet.getByText(`We sent a link to ${typed}`)).toBeVisible();
  await expect(sheet.locator("#signin-sent-email b")).toHaveCount(0);

  await sheet.getByRole("button", { name: "Use a different email" }).click();
  await expect(sheet.getByLabel("Email", { exact: true })).toHaveValue(typed);
  await expect(sheet.getByLabel("Email", { exact: true })).toBeFocused();
  expect(page.url()).toBe(url);
});

test("a sign-in that sends no email shows the form again, with the address and the reason beside it", async ({ page }) => {
  for (const next of ["", "?next=/host/new"]) {
    await page.goto(`/login${next}`);
    const email = page.getByLabel("Email", { exact: true });
    const before = (await email.boundingBox())!;
    await email.fill("margaret@nowhere");
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(email).toBeFocused();
    await expect(email).toHaveValue("margaret@nowhere");
    await expect(email).toHaveAccessibleDescription("Please enter a valid email address.");
    const [field, reason] = [(await email.boundingBox())!, (await page.locator("#email-error").boundingBox())!];
    expect(field.y).toBeCloseTo(before.y, 0);
    const gap = reason.y - (field.y + field.height);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(8);
    const button = (await page.getByRole("button", { name: "Email me a sign-in link" }).boundingBox())!;
    expect(button.y - (reason.y + reason.height)).toBeGreaterThan(gap);
  }
});

test("the full page shows the address that was typed, and gives it back to correct without putting it in the URL", async ({ page }) => {
  const typed = `margaret-${RUN}@gmial.com`;
  await page.goto("/login?next=/host/new");
  // The e2e server sends no email, so this arrives the way a mistyped code does.
  await page.evaluate((email) => {
    const form = document.createElement("form");
    form.method = "post";
    form.action = "/login/code";
    for (const [name, value] of Object.entries({ email, code: "000000", next: "/host/new" })) {
      const input = document.createElement("input");
      input.name = name;
      input.value = value;
      form.append(input);
    }
    document.body.append(form);
    form.submit();
  }, typed);
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.locator("main").getByText(typed, { exact: true })).toBeInViewport({ ratio: 1 });

  await page.getByRole("button", { name: "Use a different email" }).click();
  await expect(page.getByRole("heading", { name: "Create your event" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue(typed);
  await expect(page.getByLabel("Email")).toBeFocused();
  expect(page.url()).not.toContain("margaret");
});

test("asking for the email again that can't be sent stays on Check your email and says why", async ({ page }) => {
  const typed = `again-${RUN}@example.com`;
  await page.goto("/login");
  // The e2e server sends no email, so this arrives the way a mistyped code does.
  await page.evaluate((email) => {
    const form = document.createElement("form");
    form.method = "post";
    form.action = "/login/code";
    for (const [name, value] of Object.entries({ email, code: "000000" })) {
      const input = document.createElement("input");
      input.name = name;
      input.value = value;
      form.append(input);
    }
    document.body.append(form);
    form.submit();
  }, typed);
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByText("check your spam folder too")).toBeVisible();

  await page.getByRole("button", { name: "Send it again" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "couldn’t send the email" })).toBeVisible();
  await expect(page.locator("main").getByText(typed, { exact: true })).toBeVisible();
});

test.describe("the wall of photos on the sign-in page", () => {
  const inColour = (page: Page) =>
    page.locator(".wall img").evaluateAll((photos) => photos.filter((photo) => getComputedStyle(photo).opacity === "1").length);

  async function openCheckEmail(page: Page, email: string): Promise<void> {
    await page.goto("/login");
    // The e2e server sends no email, so this arrives the way a mistyped code does.
    await page.locator("form").evaluate((form: HTMLFormElement) => {
      form.action = "/login/code";
    });
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  }

  test("develops as the email is typed, and fades back when it is cleared", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Sign in to your photos" })).toBeVisible();
    await expect.poll(() => inColour(page)).toBe(8);
    await page.getByLabel("Email").pressSequentially("margaret");
    await expect.poll(() => inColour(page)).toBe(16);
    await page.getByLabel("Email").fill("margaret@example.com");
    await expect.poll(() => inColour(page)).toBe(32);
    await page.getByLabel("Email").fill("");
    await expect.poll(() => inColour(page)).toBe(8);
  });

  test("finishes with the code, and leaves the address and the code form in view on a phone", async ({ page }) => {
    const typed = `wall-${RUN}@example.com`;
    await openCheckEmail(page, typed);
    await expect(page.getByText(typed, { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Sign in with code" })).toBeInViewport({ ratio: 1 });
    await expect.poll(() => inColour(page)).toBe(32);
    await page.getByLabel("Or type the 6-digit code").fill("123456");
    await expect.poll(() => inColour(page)).toBe(40);
  });

  test("keeps the field clear of an iPhone's keyboard without scrolling, and the photos below the form", async ({ page }) => {
    // Measured on an iPhone: Safari left the page unscrolled, with its address pill 363px down and the keyboard under that.
    const CLEAR_OF_KEYBOARD = 363;
    const bottomOf = async (label: string) => {
      const { y, height } = (await page.getByLabel(label).boundingBox())!;
      return y + height;
    };
    const expectPhotosBelowForm = async () => {
      const button = (await page.locator("main button").last().boundingBox())!;
      expect((await page.locator(".wall").boundingBox())!.y).toBeGreaterThan(button.y + button.height);
    };
    for (const width of [320, 393]) {
      await page.setViewportSize({ width, height: 694 });
      await page.goto("/login");
      expect(await bottomOf("Email"), `${width}px`).toBeLessThanOrEqual(CLEAR_OF_KEYBOARD);
      await expectPhotosBelowForm();
    }
    await openCheckEmail(page, `wall-${RUN}@example.com`);
    expect(await bottomOf("Or type the 6-digit code")).toBeLessThanOrEqual(CLEAR_OF_KEYBOARD);
    await expectPhotosBelowForm();
  });

  test("counts an address that is given back to correct as typed", async ({ page }) => {
    await openCheckEmail(page, `wall-${RUN}@gmial.com`);
    await page.getByRole("button", { name: "Use a different email" }).click();
    await expect(page.getByLabel("Email")).toHaveValue(`wall-${RUN}@gmial.com`);
    await expect.poll(() => inColour(page)).toBe(32);
  });

  test("makes way for the form on a phone on its side, and never makes the page scroll sideways", async ({ page }) => {
    for (const size of [{ width: 932, height: 430 }, { width: 320, height: 568 }, { width: 820, height: 1180 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(size);
      await page.goto("/login");
      const isOnItsSide = size.height < 500;
      await expect(page.locator(".wall")).toBeVisible({ visible: !isOnItsSide });
      await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${size.width}px`).toBe(size.width);
    }
  });

  test("shows every photo in colour without scripts", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: VIEWPORT });
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/login`);
    await expect(page.locator(".wall span").first()).toBeVisible();
    expect(await inColour(page)).toBe(40);
  });
});
