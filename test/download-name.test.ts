import { expect, it } from "vitest";
import { downloadName } from "../src/photos";

it("names a photo after the event and the short id", () => {
  const id = "3f9a01bc-aaaa-bbbb-cccc-dddddddddddd";
  expect(downloadName("Zoë & André's Wedding", id, "image/jpeg")).toBe("zo-andr-s-wedding-3f9a01bc.jpg");
  expect(downloadName("Beach  Day", id, "image/png")).toBe("beach-day-3f9a01bc.png");
  expect(downloadName("!!!", id, "image/heic")).toBe("photo-3f9a01bc.heic");
});
