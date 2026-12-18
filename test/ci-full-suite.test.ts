import { expect, it } from "vitest";
import workflow from "../.github/workflows/ci.yml?raw";

it("runs the whole e2e suite for every folder the Worker is built from", () => {
  const pattern = /grep -qE '(\^\(src[^']+)' <<<"\$changed"/.exec(workflow)?.[1];
  expect(pattern).toBeDefined();
  const runsFullSuite = new RegExp(pattern!);
  for (const file of ["src/index.ts", "fonts/albert-sans-variable.woff2", "images/preview.png", "migrations/0001_init.sql", "wrangler.jsonc"]) expect(file).toMatch(runsFullSuite);
  expect("docs/map.md").not.toMatch(runsFullSuite);
});
