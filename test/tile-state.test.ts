import { expect, it } from "vitest";
import { tileLook } from "../src/features/event-page/client/_tile-state";

it("says where each unsent photo is on its way to being shared", () => {
  expect(tileLook("waiting")).toEqual({ state: "uploading", label: "Uploading" });
  expect(tileLook("uploading")).toEqual({ state: "uploading", label: "Uploading" });
  expect(tileLook("retrying")).toEqual({ state: "retrying", label: "Uploading" });
  expect(tileLook("failed")).toEqual({ state: "failed", label: "Didn’t upload" });
  expect(tileLook("sent")).toEqual({ state: "sent", label: "Uploaded" });
});
