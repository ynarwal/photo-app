export type Mutant = {
  id: string;
  mutatorName: string;
  replacement?: string;
  status: string;
  location: { start: { line: number; column: number }; end: { line: number; column: number } };
};
export type MutationReport = { files: Record<string, { source?: string; mutants: Mutant[] }> };
export type Issue = { title: string; body: string };

const DETECTED = new Set(["Killed", "Timeout"]);
const UNDETECTED = new Set(["Survived", "NoCoverage"]);
const MAX_LISTED = 50;
const MAX_REPLACEMENT = 80;

function describeMutant(mutant: Mutant): string {
  const flat = (mutant.replacement ?? "").replace(/\s+/g, " ").trim();
  const shown = flat.length > MAX_REPLACEMENT ? `${flat.slice(0, MAX_REPLACEMENT)}...` : flat;
  const replaced = mutant.replacement === undefined ? "" : `, replaced with \`${shown}\``;
  return `- line ${mutant.location.start.line}: ${mutant.mutatorName}${replaced} (${mutant.status})`;
}

function issueBody(path: string, score: number, breakThreshold: number, undetected: Mutant[], runUrl: string): string {
  const sorted = [...undetected].sort((a, b) => a.location.start.line - b.location.start.line);
  const listed = sorted.slice(0, MAX_LISTED).map(describeMutant);
  const hidden = sorted.length - listed.length;
  if (hidden > 0) listed.push(`...and ${hidden} more.`);
  return [
    `The scheduled mutation run on main scored \`${path}\` at ${score.toFixed(2)}%, under the ${breakThreshold}% break threshold, so \`npm run mutate\` fails.`,
    `Mutants that no test caught:\n\n${listed.join("\n")}`,
    `Done when: \`npx stryker run --mutate ${path}\` scores at least ${breakThreshold}%. Add tests of behaviour that kill the survivors in code that matters, and say in the pull request which survivors are equivalent mutants.`,
    `Run, with the HTML report attached: ${runUrl}`,
  ].join("\n\n");
}

export function mutationIssues(report: MutationReport, breakThreshold: number, runUrl: string): Issue[] {
  const issues: Issue[] = [];
  for (const path of Object.keys(report.files).sort()) {
    const mutants = report.files[path]!.mutants;
    const detected = mutants.filter((mutant) => DETECTED.has(mutant.status)).length;
    const undetected = mutants.filter((mutant) => UNDETECTED.has(mutant.status));
    const counted = detected + undetected.length;
    if (counted === 0) continue;
    const score = (detected / counted) * 100;
    if (score >= breakThreshold) continue;
    issues.push({ title: `Raise the mutation score of ${path}`, body: issueBody(path, score, breakThreshold, undetected, runUrl) });
  }
  return issues;
}

declare const process: { argv: string[]; exitCode?: number };

async function main(): Promise<void> {
  const [reportPath, runUrl] = process.argv.slice(2);
  if (!reportPath || !runUrl) {
    console.error("Usage: node scripts/mutation-issues.ts <path to mutation.json> <run url>");
    process.exitCode = 1;
    return;
  }
  const fs = await import("node:fs");
  const report = JSON.parse(fs.readFileSync(reportPath, "utf8")) as MutationReport;
  const config = JSON.parse(fs.readFileSync("stryker.config.json", "utf8")) as { thresholds: { break: number } };
  for (const issue of mutationIssues(report, config.thresholds.break, runUrl)) console.log(JSON.stringify(issue));
}

if (process.argv[1]?.endsWith("mutation-issues.ts")) await main();
