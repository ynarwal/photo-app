import { type Page } from "./test";

// On a phone these host actions sit behind the photo's More button.
export async function chooseFromMore(host: Page, name: string): Promise<void> {
  await host.locator("#more-btn").click();
  await host.locator("#more-sheet").getByRole("button", { name, exact: true }).click();
}
