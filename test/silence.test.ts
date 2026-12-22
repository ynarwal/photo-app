import { expect, it } from "vitest";
import { createSilenceWatch } from "../src/features/event-page/client/_silence";

it("reports silence only after that many ticks with nothing heard", () => {
  const watch = createSilenceWatch({ silentTicks: 3, mostTicks: 100 });
  expect([watch.tick(), watch.tick()]).toEqual(["waiting", "waiting"]);
  watch.heard();
  expect([watch.tick(), watch.tick(), watch.tick()]).toEqual(["waiting", "waiting", "silent"]);
});

it("ends a job that keeps talking but never finishes", () => {
  const watch = createSilenceWatch({ silentTicks: 3, mostTicks: 4 });
  const verdicts = [1, 2, 3, 4].map(() => {
    watch.heard();
    return watch.tick();
  });
  expect(verdicts).toEqual(["waiting", "waiting", "waiting", "too long"]);
});
