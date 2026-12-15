import { describe, expect, it } from "vitest";

const SPECS = import.meta.glob<string>("../e2e/**/*.spec.ts", { query: "?raw", import: "default", eager: true });
const E2E_FILES = import.meta.glob<string>(["../e2e/**/*.ts", "!../e2e/worker.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const WORKER_FILE = import.meta.glob<string>("../e2e/worker.ts", { query: "?raw", import: "default", eager: true });
const OWN_SERVER_OR_DATABASE = /(localhost|127\.0\.0\.1):\d|d1 execute/;

function linesBypassingWorker(files: Record<string, string>): string[] {
  return Object.entries(files).flatMap(([path, text]) =>
    text
      .split("\n")
      .map((line, index) => ({ line, at: `${path}:${index + 1}` }))
      .filter(({ line }) => OWN_SERVER_OR_DATABASE.test(line))
      .map(({ at }) => at),
  );
}

describe("e2e specs", () => {
  it("import test from the shared fixture that fails on browser errors", () => {
    expect(Object.keys(SPECS).length).toBeGreaterThan(10);
    const bypassing = Object.entries(SPECS)
      .filter(([, text]) => /from "@playwright\/test"/.test(text))
      .map(([path]) => path);
    expect(bypassing).toEqual([]);
  });

  it("flag a hard-coded port or d1 execute and pass BASE_URL", () => {
    const files = {
      "e2e/port.spec.ts": 'import { BASE_URL } from "./worker";\nawait page.goto("http://localhost:8787/e/abc");',
      "e2e/loopback.spec.ts": 'await page.goto("http://127.0.0.1:8788/");',
      "e2e/sql.spec.ts": 'execSync("npx wrangler d1 execute photo-app --local");',
      "e2e/good.spec.ts": 'await page.goto(`${BASE_URL}/e/abc`);\nawait runSql("SELECT 1");',
    };
    expect(linesBypassingWorker(files)).toEqual(["e2e/port.spec.ts:2", "e2e/loopback.spec.ts:1", "e2e/sql.spec.ts:1"]);
  });

  it("use their worker's server and database from e2e/worker.ts", () => {
    expect(Object.keys(E2E_FILES)).not.toContain("../e2e/worker.ts");
    expect(Object.keys(E2E_FILES).length).toBeGreaterThan(Object.keys(SPECS).length);
    expect(linesBypassingWorker(E2E_FILES)).toEqual([]);
  });

  it("run test SQL in-process on their worker's database, without starting wrangler per call", () => {
    const worker = WORKER_FILE["../e2e/worker.ts"]!;
    expect(worker).toMatch(/from "node:sqlite"/);
    expect(worker).not.toMatch(/node:child_process/);
  });
});
