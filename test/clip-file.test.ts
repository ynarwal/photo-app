import { expect, it } from "vitest";
import { CLIP_MAX_BYTES, CLIP_MAX_SECONDS as SERVER_MAX_SECONDS, VIDEO_TYPES } from "../src/features/photo-files/clips/upload";
import { CLIP_MAX_SECONDS, clipRefusal, clipType, isVideo, lengthRefusal, pickerAccept } from "../src/features/event-page/client/_clip-file";

const RULES = { isAllowed: true, maxBytes: CLIP_MAX_BYTES };
const MOV = { name: "IMG_1.MOV", type: "video/quicktime", size: 5_000_000 };

it("knows a video by its type, or by its name when the phone gives no type", () => {
  expect(isVideo(MOV)).toBe(true);
  expect(isVideo({ name: "IMG_1.MOV", type: "" })).toBe(true);
  expect(isVideo({ name: "VID_2.3gp", type: "" })).toBe(true);
  expect(isVideo({ name: "VID_2.mp4", type: "application/octet-stream" })).toBe(true);
  expect(isVideo({ name: "IMG_1.HEIC", type: "application/octet-stream" })).toBe(false);
  expect(isVideo({ name: "IMG_1.HEIC", type: "" })).toBe(false);
  expect(isVideo({ name: "IMG_1.jpg", type: "image/jpeg" })).toBe(false);
  expect(isVideo({ name: "noextension", type: "" })).toBe(false);
});

it("gives every video it takes one of the types the server takes", () => {
  const named = ["a.mp4", "a.M4V", "a.mov", "a.qt", "a.webm", "a.3gp"].map((name) => clipType({ name, type: "" }));
  expect(named).toEqual(["video/mp4", "video/mp4", "video/quicktime", "video/quicktime", "video/webm", "video/3gpp"]);
  expect(named.every((type) => type !== null && VIDEO_TYPES.has(type))).toBe(true);
  expect(clipType({ name: "a", type: "video/x-m4v" })).toBe("video/mp4");
  expect(clipType({ name: "a.mp4", type: "video/mp4;codecs=avc1" })).toBe("video/mp4");
  expect(clipType({ name: "a.MOV", type: "application/octet-stream" })).toBe("video/quicktime");
  expect(clipType({ name: "a.mkv", type: "video/x-matroska" })).toBeNull();
});

it("says why a video can't be shared before anything is sent", () => {
  expect(clipRefusal(MOV, RULES)).toBeNull();
  expect(clipRefusal({ ...MOV, size: CLIP_MAX_BYTES }, RULES)).toBeNull();
  expect(clipRefusal({ ...MOV, size: CLIP_MAX_BYTES + 1 }, RULES)).toBe("Videos can be up to 100 MB. Trim it in your photos app and add it again.");
  expect(clipRefusal({ ...MOV, size: 0 }, RULES)).toContain("IMG_1.MOV can’t be opened as a video.");
  expect(clipRefusal({ name: "a.mkv", type: "video/x-matroska", size: 9 }, RULES)).toContain("a.mkv is a kind of video that can’t be shared.");
  expect(clipRefusal(MOV, { ...RULES, isAllowed: false })).toBe("Videos can’t be added to this event, only photos.");
});

it("refuses a video over 30 seconds, with the half second phones run over", () => {
  expect(CLIP_MAX_SECONDS).toBe(SERVER_MAX_SECONDS);
  expect(lengthRefusal(30_500)).toBeNull();
  expect(lengthRefusal(30_501)).toBe("Videos can be up to 30 seconds. Trim it in your photos app and add it again.");
});

it("offers videos in the gallery of an event that takes them, and never on the camera button", () => {
  expect(pickerAccept("gallery", true)).toBe("image/*,video/*");
  expect(pickerAccept("gallery", false)).toBe("image/*");
  expect(pickerAccept("camera", true)).toBe("image/*");
});
