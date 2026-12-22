import { expect, it } from "vitest";
import { createUploadStatus, type Counts } from "../src/features/event-page/client/_upload-status";

function statusFor(counts: Partial<Counts>): string | null {
  const line = { hidden: true, textContent: "", replaceChildren() {} };
  const show = createUploadStatus({
    status: line,
    announcer: { hidden: false, textContent: "" },
    makeRetryButton: () => ({ hidden: false, textContent: "", type: "", addEventListener() {} }),
    retryAll: () => {},
  });
  show({ total: 1, finished: 0, failed: 0, blocked: 0, waitingOnLimit: false, ...counts });
  return line.textContent;
}

it("says a video is being got ready until something is on its way", () => {
  expect(statusFor({ videos: 1, preparing: 1 })).toBe("Getting your video ready");
  expect(statusFor({ total: 3, videos: 2, preparing: 2, finished: 1 })).toBe("Getting 2 videos ready");
  expect(statusFor({ total: 3, videos: 1, preparing: 1 })).toBe("Uploading 1 of 3");
  expect(statusFor({ videos: 1 })).toBe("Uploading 1 of 1");
});

it("calls a video a video, and a mixed batch both", () => {
  expect(statusFor({ videos: 1, finished: 1 })).toBe("Video uploaded");
  expect(statusFor({ finished: 1 })).toBe("Photo uploaded");
  expect(statusFor({ videos: 1, blocked: 1 })).toBe("1 video can’t be uploaded. Tap it to see why.");
  expect(statusFor({ total: 2, blocked: 2 })).toBe("2 photos can’t be uploaded. Tap one to see why.");
  expect(statusFor({ total: 3, videos: 1, finished: 2, blocked: 1 })).toBe("1 photo or video can’t be uploaded. Tap it to see why.");
  expect(statusFor({ total: 3, videos: 1, waitingForSignal: 3 })).toBe("3 photos and videos waiting for signal");
  expect(statusFor({ total: 2, videos: 2, waitingForSignal: 2 })).toBe("2 videos waiting for signal");
  expect(statusFor({ videos: 1, slow: true })).toBe("Slow connection. Your videos will keep trying.");
});
