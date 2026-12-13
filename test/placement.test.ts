import { describe, expect, it } from "vitest";
import wranglerConfig from "../wrangler.jsonc?raw";

describe("worker placement", () => {
  it("uses Smart Placement", () => {
    const config = JSON.parse(wranglerConfig);
    expect(config.placement).toEqual({ mode: "smart" });
  });
});
