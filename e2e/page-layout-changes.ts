import type { EventKind, Visitor } from "./page-layout-rules";
import { expect, type Page } from "./test";

// The states of an event's pages that only come after they have loaded, and how a person gets to each.
export type Change = {
  name: string;
  event: EventKind;
  as: Visitor;
  // The guest page, unless this names a page under it.
  under?: "slideshow";
  make?: (page: Page) => Promise<void>;
  // Done after every change of size, because a page brings a tab into view when it is pressed, and hides a slideshow's buttons a moment after they are asked for.
  press?: (page: Page) => Promise<void>;
};

const PHOTO = "e2e/photos/plain.jpg";

async function firstPhotoIsAdded(page: Page): Promise<void> {
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(1);
  // The thanks for a first photo lie over the page for eight seconds.
  await expect(page.locator("#toast")).toContainText("1 of 1 photo");
  await page.locator("#toast-dismiss").click();
  await expect(page.locator("#toast")).toBeHidden();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
}

// Pressed from script, because Playwright scrolls to a tab before it taps, which would hide one left out of view.
const pressTab = (name: string, shows: string) => async (page: Page) => {
  const tab = page.locator("#tabs .tab", { hasText: name });
  await tab.evaluate((button: HTMLElement) => button.click());
  await expect(tab).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(shows).first()).toBeVisible();
};

async function firstSlideShows(page: Page): Promise<void> {
  await expect(page.locator("#stage img.on")).toBeVisible();
}

async function wakeControls(page: Page): Promise<void> {
  await page.mouse.move(10, 10);
  await page.mouse.move(20, 10);
  await expect(page.locator("#controls")).toBeVisible();
}

async function startEditing(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Edit event" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
}

export const CHANGES: Change[] = [
  {
    name: "the guest page after the first upload",
    event: "new",
    as: "guest",
    make: async (page) => {
      await page.locator("#pick").setInputFiles(PHOTO);
      await firstPhotoIsAdded(page);
    },
  },
  {
    name: "the guest page after the first upload, in an album with no photos",
    event: "challenges",
    as: "guest",
    make: async (page) => {
      const chooser = page.waitForEvent("filechooser");
      await page.locator("#challenges .challenge", { hasText: "The best outfit" }).click();
      await (await chooser).setFiles(PHOTO);
      await firstPhotoIsAdded(page);
    },
    press: pressTab("Someone laughing", "#empty"),
  },
  { name: "the guest page with the last album open and no photos", event: "challenges", as: "guest", press: pressTab("The view", "#empty") },
  { name: "the guest page with an album of a very long name open", event: "long words", as: "guest", press: pressTab("Rechts", "#grid button.open") },
  { name: "the guest page with the albums open", event: "busy", as: "guest", press: pressTab("Albums", "#shelf .name") },
  { name: "the guest page with albums of very long names open", event: "long words", as: "guest", press: pressTab("Albums", "#shelf .name") },
  { name: "the guest page with the guestbook open", event: "busy", as: "guest", press: pressTab("Guestbook", "#guestbook li") },
  { name: "the guest page with an empty guestbook open", event: "challenges", as: "guest", press: pressTab("Guestbook", "#gb-empty") },
  {
    name: "the guest page while selecting photos",
    event: "busy",
    as: "guest",
    make: async (page) => {
      await page.locator("#select-toggle").click();
      await page.locator("#grid button.open").first().click();
      await expect(page.locator("#selected-count")).toHaveText("1 selected");
    },
  },
  {
    name: "the guest page with a photo open",
    event: "busy",
    as: "guest",
    make: async (page) => {
      await page.locator("#grid button.open").nth(1).click();
      await expect(page.locator("#viewer #next")).toBeVisible();
    },
  },
  { name: "the guest page while the host edits the event", event: "busy", as: "host", make: startEditing },
  { name: "the guest page while the host edits an event with no photos", event: "challenges", as: "host", make: startEditing },
  { name: "the slideshow of a busy event with its buttons showing", event: "busy", as: "stranger", under: "slideshow", make: firstSlideShows, press: wakeControls },
  { name: "the slideshow of an event with no photos with its buttons showing", event: "challenges", as: "stranger", under: "slideshow", press: wakeControls },
];
