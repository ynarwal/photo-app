import { expect, it } from "vitest";
import { afterFailedView } from "../src/features/event-page/client/_view-answer";

it("stays on the page when a tab or filter gets no answer at all", () => {
  expect(afterFailedView("no-answer", "")).toEqual({ kind: "stay", message: "Couldn’t load the photos. Try again." });
});

it("leaves for the server's own page when it answered with an error, such as a revoked link", () => {
  expect(afterFailedView("refused", "")).toEqual({ kind: "leave" });
});

it("stays on the page for an album or Highlights either way", () => {
  for (const answer of ["refused", "no-answer"] as const) {
    expect(afterFailedView(answer, "7")).toEqual({ kind: "stay", message: "Couldn’t open the album. Try again." });
    expect(afterFailedView(answer, "starred")).toEqual({ kind: "stay", message: "Couldn’t open Highlights. Try again." });
  }
});
