import { expect, it } from "vitest";
import * as worker from "../src";

it("exports only functions and handlers from the Worker's main module, as workerd requires", () => {
  const rejected = Object.entries(worker)
    .filter(([, value]) => {
      const isFunction = typeof value === "function";
      const isHandler = typeof value === "object" && value !== null && "fetch" in value;
      return !isFunction && !isHandler;
    })
    .map(([name]) => name);
  expect(rejected).toEqual([]);
});
