import { expect, it } from "vitest";
import { currentSection } from "../src/features/host-event-page/client/_section-nav";

const LINE = 80;

it("marks the first section until a later one reaches the line", () => {
  const scrolledTo = (tops: number[]) => currentSection({ tops, line: LINE, isAtEnd: false, followed: -1 });
  expect(scrolledTo([500, 1100, 1400, 1800])).toBe(0);
  expect(scrolledTo([80, 700, 1000, 1400])).toBe(0);
  expect(scrolledTo([-520, 80, 380, 780])).toBe(1);
  expect(scrolledTo([-820, -220, 79, 480])).toBe(2);
});

it("marks the last section at the end of the page, even when it can't scroll up to the line", () => {
  expect(currentSection({ tops: [-900, -300, 20, 400], line: LINE, isAtEnd: true, followed: -1 })).toBe(3);
});

it("marks the section jumped to when the page ends before it reaches the line, until it leaves the screen", () => {
  expect(currentSection({ tops: [-500, 100, 300, 600], line: LINE, isAtEnd: true, followed: 2 })).toBe(2);
  expect(currentSection({ tops: [-900, -300, -20, 400], line: LINE, isAtEnd: true, followed: 2 })).toBe(3);
});
