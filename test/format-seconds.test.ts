import { beforeAll, describe, expect, it } from "vitest";

type FormatSeconds = typeof import("../src/features/guestbook/client/_format-seconds");

let formatSeconds: FormatSeconds["formatSeconds"];

beforeAll(async () => {
  ({ formatSeconds } = await import("../src/features/guestbook/client/_format-seconds"));
});

describe("formatSeconds", () => {
  it("shows zero as 0:00", () => {
    expect(formatSeconds(0)).toBe("0:00");
  });

  it("pads single-digit seconds under a minute", () => {
    expect(formatSeconds(5)).toBe("0:05");
    expect(formatSeconds(9)).toBe("0:09");
  });

  it("does not pad two-digit seconds", () => {
    expect(formatSeconds(10)).toBe("0:10");
    expect(formatSeconds(59)).toBe("0:59");
  });

  it("rolls over at exactly one minute", () => {
    expect(formatSeconds(60)).toBe("1:00");
    expect(formatSeconds(61)).toBe("1:01");
    expect(formatSeconds(69)).toBe("1:09");
    expect(formatSeconds(70)).toBe("1:10");
  });

  it("shows the one-minute voice limit and longer lengths", () => {
    expect(formatSeconds(119)).toBe("1:59");
    expect(formatSeconds(120)).toBe("2:00");
    expect(formatSeconds(600)).toBe("10:00");
    expect(formatSeconds(3599)).toBe("59:59");
    expect(formatSeconds(3600)).toBe("60:00");
  });

  it("keeps the fraction in the seconds and floors the minutes", () => {
    expect(formatSeconds(65.5)).toBe("1:5.5");
    expect(formatSeconds(0.5)).toBe("0:0.5");
  });

  it("floors the minutes of a negative length", () => {
    expect(formatSeconds(-1)).toBe("-1:-1");
  });
});
