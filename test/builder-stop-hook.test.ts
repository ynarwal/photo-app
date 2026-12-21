import { describe, expect, it } from "vitest";
import { CHECKS, checksFor, explainRelated, MAX_RELATED_SPECS, relatedSpecs, routeStem, routeStems, stopHookActive, tail, TAIL_LINES, verdict } from "../scripts/builder-stop-hook";

function byRepoPath(files: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(files).map(([file, source]) => [file.replace(/^\.\.\//, ""), source]));
}

const FEATURE_SOURCES = byRepoPath(import.meta.glob<string>("../src/features/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }));
const SPEC_SOURCES = byRepoPath(import.meta.glob<string>("../e2e/**/*.spec.ts", { query: "?raw", import: "default", eager: true }));

const LONG_OUTPUT = Array.from({ length: 100 }, (_, i) => `line ${i + 1}`).join("\n");

describe("builder stop hook", () => {
  it("lets the builder stop when every check passes", () => {
    const result = verdict([
      { command: "npm run typecheck", passed: true, output: "ok" },
      { command: "npm test", passed: true, output: "ok" },
    ]);
    expect(result).toEqual({ exitCode: 0, message: "" });
  });

  it("blocks with the tail of the failing check's output", () => {
    const result = verdict([
      { command: "npm run typecheck", passed: true, output: "ok" },
      { command: "npm test", passed: false, output: LONG_OUTPUT },
    ]);
    expect(result.exitCode).toBe(2);
    expect(result.message).toContain("`npm test` fails");
    expect(result.message).toContain("line 100");
    expect(result.message).toContain(`line ${100 - TAIL_LINES + 1}\n`);
    expect(result.message).not.toContain(`line ${100 - TAIL_LINES}\n`);
  });

  it("names the first failing check", () => {
    const result = verdict([{ command: "npm run typecheck", passed: false, output: "error TS2322" }]);
    expect(result.exitCode).toBe(2);
    expect(result.message).toContain("`npm run typecheck` fails");
    expect(result.message).toContain("error TS2322");
  });

  it("keeps only the last lines, ignoring a trailing newline", () => {
    expect(tail("a\nb\nc\n", 2)).toBe("b\nc");
  });

  it("runs only the type check and tests when no e2e spec changed", () => {
    expect(checksFor([])).toEqual(CHECKS);
    expect(checksFor(["src/features/upload/views.tsx", "e2e/worker.ts", "test/upload.test.ts"])).toEqual(CHECKS);
  });

  it("then runs only the changed e2e specs and checks they fail on main", () => {
    const checks = checksFor(["src/features/upload/views.tsx", "e2e/upload.spec.ts", "e2e/worker.ts", "e2e/host/logo.spec.ts"]);
    expect(checks).toEqual([
      ...CHECKS,
      "npx playwright test e2e/upload.spec.ts e2e/host/logo.spec.ts --retries=1 --reporter=list",
      "node scripts/new-tests-fail-on-main.ts --e2e",
    ]);
  });

  it("skips spec paths that aren't safe to pass to a shell", () => {
    expect(checksFor(["e2e/odd name.spec.ts", "e2e/x.spec.ts; rm -rf ."])).toEqual(CHECKS);
  });

  it("finds the fixed start of each route path", () => {
    expect(routeStem("/stripe/webhook")).toBe("/stripe/webhook");
    expect(routeStem("${EVENT_BASE_PATH}/photos/known")).toBe("/photos/known");
    expect(routeStem("/photos/:id{[0-9a-f-]{36}}/like")).toBe("/photos");
    expect(routeStem("${PACKS_PATH}/logo/:logo{[0-9a-f]{32}}")).toBe("/logo");
    expect(routeStem("/")).toBe("");
    expect(routeStems('routes.get("/", a);\nroutes.post("/new", b);\nroutes.post(\n  "/stripe/webhook", c);')).toEqual(["/stripe/webhook"]);
  });

  it("picks the specs that request a route of a changed feature, and says why", () => {
    const features = { "src/features/plans/routes.ts": 'routes.post("/stripe/webhook", x);', "src/features/albums/routes.ts": 'routes.post("/albums", x);' };
    const specs = {
      "e2e/gift.spec.ts": "await fetch(`${BASE_URL}/stripe/webhook`, { method: 'POST' });",
      "e2e/webhooks.spec.ts": 'const path = "/stripe/webhooks-log";',
      "e2e/albums.spec.ts": "await page.goto(`/e/${token}/albums`);",
    };
    const related = relatedSpecs(["src/features/plans/queries.ts"], features, specs);
    expect(related).toEqual([{ spec: "e2e/gift.spec.ts", route: "/stripe/webhook", feature: "plans" }]);
    expect(checksFor(["src/features/plans/queries.ts"], related)).toEqual([...CHECKS, "npx playwright test e2e/gift.spec.ts --retries=1 --reporter=list"]);
    expect(explainRelated(related)).toContain("e2e/gift.spec.ts requests /stripe/webhook, a route of src/features/plans/");
    expect(relatedSpecs(["src/features/plans/queries.ts", "e2e/gift.spec.ts"], features, specs)).toEqual([]);
  });

  it("prefers specs that request a longer, more specific route when there are too many", () => {
    const features = { "src/features/photos/routes.ts": 'routes.post("/photos", x);\nroutes.post("/photos/delete-by", y);' };
    const specs: Record<string, string> = { "e2e/z-delete.spec.ts": 'post("/photos/delete-by")' };
    for (let i = 0; i < MAX_RELATED_SPECS + 2; i++) specs[`e2e/a${i}.spec.ts`] = 'post("/photos")';
    const related = relatedSpecs(["src/features/photos/routes.ts"], features, specs);
    expect(related).toHaveLength(MAX_RELATED_SPECS);
    expect(related[0]).toEqual({ spec: "e2e/z-delete.spec.ts", route: "/photos/delete-by", feature: "photos" });
  });

  it("names the related specs when they fail", () => {
    const why = explainRelated([{ spec: "e2e/gift.spec.ts", route: "/stripe/webhook", feature: "plans" }]);
    const result = verdict([{ command: "npx playwright test e2e/gift.spec.ts", passed: false, output: "1 failed" }], why);
    expect(result.message).toContain("e2e/gift.spec.ts requests /stripe/webhook");
    expect(result.message).toContain("1 failed");
  });

  it("selects gift.spec.ts for the diff of #1567 and nothing for a docs-only diff", () => {
    const diff = ["docs/gift-plan.md", "migrations/0054_gift_emailed.sql", "src/features/plans/gift.ts", "src/features/plans/queries.ts", "src/features/plans/routes.ts", "test/gifts.test.ts"];
    const specs = relatedSpecs(diff, FEATURE_SOURCES, SPEC_SOURCES).map((match) => match.spec);
    expect(specs).toContain("e2e/gift.spec.ts");
    expect(relatedSpecs(["docs/factory.md", "docs/map.md"], FEATURE_SOURCES, SPEC_SOURCES)).toEqual([]);
  });

  it("keeps the related specs to a small set for every feature", () => {
    const features = new Set(Object.keys(FEATURE_SOURCES).flatMap((file) => /^src\/features\/([a-z0-9-]+)\//.exec(file)?.[1] ?? []));
    for (const feature of features) {
      expect(relatedSpecs([`src/features/${feature}/index.ts`], FEATURE_SOURCES, SPEC_SOURCES).length).toBeLessThanOrEqual(MAX_RELATED_SPECS);
    }
    expect(Object.keys(SPEC_SOURCES).length).toBeGreaterThan(MAX_RELATED_SPECS * 4);
  });

  it("reads stop_hook_active from the hook's input", () => {
    expect(stopHookActive('{"session_id":"x","stop_hook_active":true}')).toBe(true);
    expect(stopHookActive('{"session_id":"x","stop_hook_active":false}')).toBe(false);
    expect(stopHookActive('{"session_id":"x"}')).toBe(false);
    expect(stopHookActive("not json")).toBe(false);
  });
});
