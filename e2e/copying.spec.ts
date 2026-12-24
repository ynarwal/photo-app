import { expect, test, type Page } from "./test";
import { hostEvent } from "./host-event";
import { joinAs } from "./join";

function refuseClipboard(): void {
  navigator.clipboard.writeText = () => Promise.reject(new DOMException("Write permission denied.", "NotAllowedError"));
}

function removeClipboard(): void {
  Object.defineProperty(navigator, "clipboard", { value: undefined });
}

const says = (page: Page, message: string) => expect(page.locator("#toast")).toContainText(message);

for (const [what, breakClipboard] of [["refuses to copy", refuseClipboard], ["has no clipboard", removeClipboard]] as const) {
  test(`a browser that ${what} is told so, and never that the link was copied`, async ({ browser }) => {
    const { host, id, path } = await hostEvent(browser, { name: "Copying" });
    await host.addInitScript(breakClipboard);
    await host.goto(`/host/events/${id}`);
    await host.getByRole("button", { name: "Copy link" }).click();
    await says(host, "Couldn’t copy the link.");

    await host.getByRole("button", { name: "Messages" }).click();
    await host.getByRole("button", { name: "Copy invite" }).click();
    await says(host, "Couldn’t copy it. Press and hold the words to copy them.");
    await expect(host.getByRole("button", { name: "Copied invite" })).toHaveCount(0);

    await host.goto(path);
    await host.getByRole("button", { name: "Share link" }).click();
    await says(host, "Couldn’t copy the link.");

    const guest = await (await browser.newContext()).newPage();
    await guest.addInitScript(breakClipboard);
    await guest.goto(path);
    await joinAs(guest, "Cleo");
    await guest.getByRole("button", { name: /^Change your name/ }).click();
    await guest.getByRole("button", { name: "Invite someone" }).click();
    await says(guest, "Couldn’t copy the link.");
  });
}

test("a QR code that can't be fetched says so, and downloads on the next try", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "QR signal" });
  await host.goto(`/host/events/${id}`);
  await host.getByRole("button", { name: "Show QR code" }).click();
  await host.route("**/qr.svg", (route) => route.abort());
  const png = host.getByRole("button", { name: "Download QR code" });
  await png.click();
  await says(host, "Couldn’t download the QR code. Check your connection and try again.");
  await host.unroute("**/qr.svg");
  const download = host.waitForEvent("download");
  await png.click();
  expect((await download).suggestedFilename()).toBe("qr-signal-qr.png");
  await expect(host.locator("#toast")).toBeHidden();
});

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
