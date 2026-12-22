import { randomBytes } from "node:crypto";
import { joinAs } from "./join";
import { expect, test, type Page } from "./test";
import { runSql } from "./worker";

type Microphone = { asked: number; allow: () => void; live: () => number };
type WithMicrophone = { microphone: Microphone };

// A microphone that waits to be allowed, and says how many of its streams are still on.
function standInMicrophone() {
  const streams: MediaStream[] = [];
  const waiting: (() => void)[] = [];
  const microphone: Microphone = {
    asked: 0,
    allow: () => waiting.splice(0).forEach((yes) => yes()),
    live: () => streams.flatMap((stream) => stream.getTracks()).filter((track) => track.readyState === "live").length,
  };
  (window as unknown as WithMicrophone).microphone = microphone;
  navigator.mediaDevices.getUserMedia = async () => {
    microphone.asked++;
    await new Promise<void>((resolve) => waiting.push(resolve));
    const { stream } = new AudioContext().createMediaStreamDestination();
    streams.push(stream);
    return stream;
  };
}

const allow = (page: Page) => page.evaluate(() => (window as unknown as WithMicrophone).microphone.allow());
const asked = (page: Page) => page.evaluate(() => (window as unknown as WithMicrophone).microphone.asked);
const live = (page: Page) => page.evaluate(() => (window as unknown as WithMicrophone).microphone.live());

async function openNoteSheet(page: Page) {
  const token = randomBytes(16).toString("hex");
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('mic@example.com', 'Microphone', '2027-01-15', '${token}', ${Date.now()}, 'guests_25')`);
  await page.addInitScript(standInMicrophone);
  await page.goto(`/e/${token}`);
  await joinAs(page, "Cleo");
  await page.locator("#guestbook-tab").click();
  await page.getByRole("button", { name: "Leave a note" }).click();
  await expect(page.locator("#gb-sheet")).toBeVisible();
}

test("a microphone allowed after the sheet was closed is turned off again", async ({ page }) => {
  await openNoteSheet(page);
  await page.locator("#gb-record").click();
  await expect.poll(() => asked(page)).toBe(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("#gb-sheet")).toBeHidden();
  await allow(page);
  await expect.poll(() => live(page)).toBe(0);

  await page.getByRole("button", { name: "Leave a note" }).click();
  await expect(page.locator("#gb-note")).toBeVisible();
  await expect(page.locator("#gb-recorder")).toBeHidden();
});

test("tapping record twice asks once, and stopping turns the microphone off", async ({ page }) => {
  await openNoteSheet(page);
  await page.locator("#gb-record").dblclick();
  expect(await asked(page)).toBe(1);
  await allow(page);
  await expect(page.locator("#gb-recorder")).toBeVisible();
  expect(await live(page)).toBe(1);
  await page.locator("#gb-stop").click();
  await expect(page.locator("#gb-review")).toBeVisible();
  expect(await live(page)).toBe(0);
});
