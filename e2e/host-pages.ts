import { expect, type Page } from "./test";

export type HostPageName = "Share" | "Guest page" | "Settings" | "Stats";

export async function goToHostPage(page: Page, name: HostPageName) {
  const nav = page.getByRole("navigation", { name: "Event pages" });
  const href = await nav.getByRole("link", { name, exact: true }).getAttribute("href");
  if (href === null) throw new Error(`The ${name} link has no address`);
  await page.goto(href);
  await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
}
