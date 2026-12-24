import { expect, it } from "vitest";
import { serverWords } from "../src/features/event-page/client/_server-words";

it("passes on the server's own words", () => {
  expect(serverWords("An album with that name already exists.\n")).toBe("An album with that name already exists.");
});

it("has none when the server sent nothing, or a whole web page", () => {
  for (const text of ["", "  \n", "<!DOCTYPE html><html></html>", "\n<html><body>Not found</body></html>"]) expect(serverWords(text), text).toBeNull();
});
