import { hostEvent } from "./host-event";
import { expect, test } from "./test";

function removePopovers(): void {
  for (const name of ["showPopover", "hidePopover", "togglePopover"]) Reflect.deleteProperty(HTMLElement.prototype, name);
  const matches = Element.prototype.matches;
  Element.prototype.matches = function (selector: string) {
    if (selector.includes(":popover-open")) throw new DOMException(`'${selector}' is not a valid selector.`, "SyntaxError");
    return matches.call(this, selector);
  };
  navigator.clipboard.writeText = () => Promise.resolve();
}

test("a phone whose browser has no popovers still shows messages, on the page and in a sheet", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Older phone" });
  const pageErrors: string[] = [];
  host.on("pageerror", (error) => pageErrors.push(error.message));
  await host.addInitScript(removePopovers);
  await host.goto(`/host/events/${id}`);

  await host.getByRole("button", { name: "Copy link" }).click();
  await expect(host.locator("#toast.shown")).toContainText("Copied");
  await host.locator("#toast-dismiss").evaluate((button: HTMLElement) => button.click());
  await expect(host.locator("#toast.shown")).toHaveCount(0);

  await host.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new DOMException("Write permission denied.", "NotAllowedError"));
  });
  await host.getByRole("button", { name: "Messages" }).click();
  await host.getByRole("button", { name: "Copy invite" }).click();
  await expect(host.locator("dialog[open] #toast.shown")).toContainText("Couldn’t copy it.");
  expect(pageErrors).toEqual([]);
});
