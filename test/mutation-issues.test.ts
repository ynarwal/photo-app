import { describe, expect, it } from "vitest";
import { mutationIssues, type Mutant, type MutationReport } from "../scripts/mutation-issues";

const RUN_URL = "https://github.com/o/r/actions/runs/1";

function mutant(status: string, line = 1, extra: Partial<Mutant> = {}): Mutant {
  const location = { start: { line, column: 1 }, end: { line, column: 5 } };
  return { id: `${line}-${status}`, mutatorName: "ArithmeticOperator", status, location, ...extra };
}

function report(files: Record<string, Mutant[]>): MutationReport {
  return { files: Object.fromEntries(Object.entries(files).map(([path, mutants]) => [path, { mutants }])) };
}

function many(status: string, count: number, firstLine = 1): Mutant[] {
  return Array.from({ length: count }, (_, i) => mutant(status, firstLine + i));
}

describe("mutationIssues", () => {
  it("files one issue per file under the threshold, sorted by path, and none at or above it", () => {
    const issues = mutationIssues(
      report({
        "src/zeta.ts": [mutant("Killed"), mutant("Survived")],
        "src/at.ts": [...many("Killed", 4), mutant("Survived", 9)],
        "src/good.ts": [mutant("Killed"), mutant("Killed", 2)],
        "src/alpha.ts": [mutant("Survived")],
      }),
      80,
      RUN_URL,
    );
    expect(issues.map((issue) => issue.title)).toEqual(["Raise the mutation score of src/alpha.ts", "Raise the mutation score of src/zeta.ts"]);
  });

  it("counts Killed and Timeout as detected and Survived and NoCoverage as undetected", () => {
    const issues = mutationIssues(report({ "src/a.ts": [mutant("Killed"), mutant("Timeout", 2), mutant("Survived", 3), mutant("NoCoverage", 4)] }), 80, RUN_URL);
    expect(issues[0]!.body).toContain("at 50.00%");
    expect(issues[0]!.body).toContain("line 3:");
    expect(issues[0]!.body).toContain("line 4:");
    expect(issues[0]!.body).not.toContain("line 1:");
    expect(issues[0]!.body).not.toContain("line 2:");
  });

  it("ignores CompileError, RuntimeError, Ignored and Pending mutants", () => {
    const noise = [mutant("CompileError", 5), mutant("RuntimeError", 6), mutant("Ignored", 7), mutant("Pending", 8)];
    const issues = mutationIssues(report({ "src/a.ts": [mutant("Killed"), mutant("Survived", 2), ...noise] }), 80, RUN_URL);
    expect(issues[0]!.body).toContain("at 50.00%");
    for (const line of [5, 6, 7, 8]) expect(issues[0]!.body).not.toContain(`line ${line}:`);
  });

  it("files nothing for a file with only ignored mutants or no mutants", () => {
    const issues = mutationIssues(report({ "src/a.ts": [mutant("Ignored"), mutant("CompileError", 2)], "src/b.ts": [] }), 80, RUN_URL);
    expect(issues).toEqual([]);
  });

  it("names the file, the score, the threshold, the run and the stryker command", () => {
    const [issue] = mutationIssues(report({ "src/a.ts": [mutant("Killed"), mutant("Killed", 2), mutant("Survived", 3)] }), 80, RUN_URL);
    expect(issue!.body).toContain("scored `src/a.ts` at 66.67%");
    expect(issue!.body).toContain("under the 80% break threshold");
    expect(issue!.body).toContain(`Run, with the HTML report attached: ${RUN_URL}`);
    expect(issue!.body).toContain("`npx stryker run --mutate src/a.ts` scores at least 80%");
  });

  it("lists undetected mutants by line with mutator, replacement and status", () => {
    const [issue] = mutationIssues(
      report({
        "src/a.ts": [
          mutant("Survived", 94, { mutatorName: "EqualityOperator", replacement: "a\n   >=   b " }),
          mutant("NoCoverage", 12, { mutatorName: "BlockStatement" }),
        ],
      }),
      80,
      RUN_URL,
    );
    const lines = issue!.body.split("\n").filter((line) => line.startsWith("- "));
    expect(lines).toEqual(["- line 12: BlockStatement (NoCoverage)", "- line 94: EqualityOperator, replaced with `a >= b` (Survived)"]);
  });

  it("trims long replacements", () => {
    const [issue] = mutationIssues(report({ "src/a.ts": [mutant("Survived", 1, { replacement: "x".repeat(200) })] }), 80, RUN_URL);
    expect(issue!.body).toContain(`\`${"x".repeat(80)}...\``);
    expect(issue!.body).not.toContain("x".repeat(81));
  });

  it("lists at most 50 mutants and says how many more there are", () => {
    const [issue] = mutationIssues(report({ "src/a.ts": many("Survived", 53) }), 80, RUN_URL);
    expect(issue!.body.split("\n").filter((line) => line.startsWith("- "))).toHaveLength(50);
    expect(issue!.body).toContain("...and 3 more.");
  });

  it("adds no more line when the list is not capped", () => {
    const [issue] = mutationIssues(report({ "src/a.ts": many("Survived", 50) }), 80, RUN_URL);
    expect(issue!.body).not.toContain("more.");
  });
});
