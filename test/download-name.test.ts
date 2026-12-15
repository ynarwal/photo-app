import { expect, it } from "vitest";
import { attachmentHeader, downloadName, slug } from "../src/core/photos";

const ID = "3f9a01bc-aaaa-bbbb-cccc-dddddddddddd";

it("names a photo after the event and the short id", () => {
  expect(downloadName("Beach  Day", ID, "image/png")).toBe("beach-day-3f9a01bc.png");
  expect(downloadName("!!!", ID, "image/heic")).toBe("photo-3f9a01bc.heic");
});

it("makes the same slug for photos and zips", () => {
  expect(slug("Beach  Day!", "x")).toBe("beach-day");
  expect(slug("Zoë & André's Wedding", "x")).toBe("zoë-andré-s-wedding");
  expect(slug("田中さんの結婚式", "x")).toBe("田中さんの結婚式");
  expect(slug("!!!", "event")).toBe("event");
  expect(downloadName("Zoë & André", ID, "image/jpeg")).toBe("zoë-andré-3f9a01bc.jpg");
});

it("sends an ASCII name and a UTF-8 name in the header", () => {
  expect(attachmentHeader("ana-bo.zip")).toBe("attachment; filename=\"ana-bo.zip\"; filename*=UTF-8''ana-bo.zip");
  expect(attachmentHeader("zoë-andré.zip")).toBe(
    "attachment; filename=\"zoe-andre.zip\"; filename*=UTF-8''zo%C3%AB-andr%C3%A9.zip",
  );
  const cjk = attachmentHeader("田中-3f9a01bc.jpg");
  expect(cjk).toBe("attachment; filename=\"3f9a01bc.jpg\"; filename*=UTF-8''%E7%94%B0%E4%B8%AD-3f9a01bc.jpg");
});
