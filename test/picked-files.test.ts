import { expect, it } from "vitest";
import { newFiles } from "../src/features/event-page/client/_picked-files";

const file = (name: string, size = 1, lastModified = 1) => ({ name, size, lastModified });

it("leaves out files that are already waiting, and ones picked twice", () => {
  const picked = [file("a"), file("b"), file("b"), file("b", 2), file("b", 1, 2)];
  expect(newFiles(picked, [file("a")])).toEqual([file("b"), file("b", 2), file("b", 1, 2)]);
});
