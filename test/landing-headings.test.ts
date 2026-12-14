import { describe, expect, it } from "vitest";
import { landingPage } from "../src/pages/landing";

const STOCK_LABELS = ["how it works", "features", "what guests get", "what hosts get", "questions"];

describe("landing headings", () => {
  it("never uses a stock label as a heading", () => {
    for (const isHost of [false, true]) {
      const page = landingPage(isHost);
      const headings = [...page.matchAll(/<h[23][^>]*>([^<]*)<\/h[23]>/g)].map((m) => (m[1] ?? "").trim().toLowerCase());
      expect(headings.length).toBeGreaterThan(0);
      for (const label of STOCK_LABELS) expect(headings).not.toContain(label);
    }
  });
});
