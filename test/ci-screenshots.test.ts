import { expect, it } from "vitest";
import CI from "../.github/workflows/ci.yml?raw";

it("keeps the screenshots of a failed end-to-end shard, so baselines can be refreshed from CI", () => {
  const shard = CI.slice(CI.indexOf("\n  e2e-shard:"), CI.indexOf("\n  e2e-privacy:"));
  expect(shard).toContain("- if: failure()\n        uses: actions/upload-artifact@");
  expect(shard).toContain("path: test-results/**/*.png");
});
