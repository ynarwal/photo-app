import { describe, expect, it } from "vitest";
import { CHECKS, checksFor, stopHookActive, tail, TAIL_LINES, verdict } from "../scripts/builder-stop-hook";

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

  it("reads stop_hook_active from the hook's input", () => {
    expect(stopHookActive('{"session_id":"x","stop_hook_active":true}')).toBe(true);
    expect(stopHookActive('{"session_id":"x","stop_hook_active":false}')).toBe(false);
    expect(stopHookActive('{"session_id":"x"}')).toBe(false);
    expect(stopHookActive("not json")).toBe(false);
  });
});
