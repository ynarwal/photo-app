import { expect, it } from "vitest";
import { askedZip } from "../src/features/event-page/client/_home-screen-zip";

const TOKEN = "ab".repeat(16);
const ZIP = `https://example.com/e/${TOKEN}/photos.zip`;

it("asks for every photo, the selected ones or the ones in a form", () => {
  expect(askedZip(ZIP, TOKEN)).toEqual({ photoIds: null });
  expect(askedZip(`${ZIP}?ids=a,b`, TOKEN)).toEqual({ photoIds: "a,b" });
  expect(askedZip(ZIP, TOKEN, "c,d")).toEqual({ photoIds: "c,d" });
});

it("leaves every other link and form alone", () => {
  for (const address of [`https://example.com/e/${TOKEN}`, `https://example.com/e/${TOKEN}/guestbook.zip`, `https://example.com/e/${"cd".repeat(16)}/photos.zip`, "mailto:a@example.com"]) {
    expect(askedZip(address, TOKEN), address).toBeNull();
  }
});
