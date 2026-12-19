import { describe, expect, it } from "vitest";
import { StatsCard, type EventStats } from "../src/features/stats";
import { formatCount, photoCount } from "../src/core/html";

describe("formatCount", () => {
  it("adds a separator from 1,000 up", () => {
    expect(formatCount(999)).toBe("999");
    expect(formatCount(1000)).toBe("1,000");
    expect(formatCount(1204)).toBe("1,204");
    expect(photoCount(1204)).toBe("1,204 photos");
    expect(photoCount(1)).toBe("1 photo");
  });

  it("shows 1,204 in a stats tile", () => {
    const stats = { guests: 3, photos: 1204, likes: 0, comments: 0, failedUploads: 0, medianFirstUploadMs: null, hours: new Array(24).fill(0), top: [] } as unknown as EventStats;
    const out = String(StatsCard({ stats, justMe: false, hasLikes: true, hasComments: true }));
    expect(out).toContain('<span id="stat-photos">1,204</span>');
  });
});
