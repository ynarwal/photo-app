// Finds the tests that passed only on their retry in a merged Playwright JSON report, and files a `ready`
// "Flaky e2e test" issue for each so the builder fixes it, or comments on the one already open.

export type Flake = { file: string; title: string; error: string; issueTitle: string };
export type Plan = { action: "create"; title: string; body: string; labels: string[] } | { action: "comment"; number: number; body: string };

export const TITLE_PREFIX = "Flaky e2e test: ";
export const MARKER = "<!-- flaky-e2e -->";
const MAX_ERROR = 4000;
const ANSI_COLOUR = new RegExp("\\u001b\\[[0-9;]*m", "g");

type ReportResult = { status?: string; error?: { message?: string } };
type ReportTest = { status?: string; results?: ReportResult[] };
type ReportSpec = { file: string; title: string; tests?: ReportTest[] };
type ReportSuite = { specs?: ReportSpec[]; suites?: ReportSuite[] };

function allSpecs(suites: ReportSuite[]): ReportSpec[] {
  return suites.flatMap((suite) => [...(suite.specs ?? []), ...allSpecs(suite.suites ?? [])]);
}

function firstError(test: ReportTest): string {
  const message = (test.results ?? []).find((result) => result.error?.message)?.error?.message ?? "No error message.";
  return message.replace(ANSI_COLOUR, "").slice(0, MAX_ERROR);
}

export function flakyTests(report: { suites?: ReportSuite[] }): Flake[] {
  const flakes = new Map<string, Flake>();
  for (const spec of allSpecs(report.suites ?? [])) {
    const flakyTest = (spec.tests ?? []).find((test) => test.status === "flaky");
    if (!flakyTest) continue;
    const issueTitle = `${TITLE_PREFIX}${spec.file} › ${spec.title}`;
    flakes.set(issueTitle, { file: spec.file, title: spec.title, error: firstError(flakyTest), issueTitle });
  }
  return [...flakes.values()];
}

function issueBody(flake: Flake, runUrl: string): string {
  return [
    "The scheduled e2e run on main failed this test once and passed it on the retry. Each later flake adds a comment here.",
    `Spec: \`e2e/${flake.file}\`\nTest: ${flake.title}`,
    "```\n" + flake.error + "\n```",
    `Run, with the failed attempt's trace attached: ${runUrl}`,
    "Find out why the test passes only sometimes: a race in the app, or a test that doesn't wait for what it checks. Fix that one, and rerun the spec several times (`--repeat-each`) to show it holds. Never weaken an assertion or delete a test to make it pass.",
    MARKER,
  ].join("\n\n");
}

function commentBody(flake: Flake, runUrl: string): string {
  return ["This test flaked again in the scheduled e2e run on main.", "```\n" + flake.error + "\n```", `Run, with the failed attempt's trace attached: ${runUrl}`, MARKER].join("\n\n");
}

export function planFlake(flake: Flake, openIssue: number | undefined, runUrl: string): Plan {
  if (openIssue === undefined) return { action: "create", title: flake.issueTitle, body: issueBody(flake, runUrl), labels: ["ready"] };
  return { action: "comment", number: openIssue, body: commentBody(flake, runUrl) };
}

declare const process: { argv: string[]; exitCode?: number };

type RawIssue = { number: number; title: string; author: string };

async function main(): Promise<void> {
  const [reportPath, repo, bot, runUrl] = process.argv.slice(2);
  if (!reportPath || !repo || !bot || !runUrl) {
    console.error("Usage: node scripts/flaky-tests.ts <results.json> <owner/repo> <bot login> <run url>");
    process.exitCode = 1;
    return;
  }
  const { execFileSync } = await import("node:child_process");
  const { readFileSync } = await import("node:fs");
  const gh = (args: string[]): string => execFileSync("gh", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  const ghLines = <T>(path: string, jq: string): T[] =>
    gh(["api", "--paginate", path, "--jq", jq])
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as T);

  const flakes = flakyTests(JSON.parse(readFileSync(reportPath, "utf8")));
  console.log(`Flaky tests: ${flakes.length}`);
  if (flakes.length === 0) return;

  // Only the bot's own issues count, so a stranger's issue with the same title can't keep a flake out of the queue.
  const openIssues = ghLines<RawIssue>(
    `repos/${repo}/issues?state=open&per_page=100`,
    `.[] | select(.pull_request == null and (.title | startswith("${TITLE_PREFIX}"))) | {number, title, author: .user.login}`,
  ).filter((issue) => issue.author === bot);

  for (const flake of flakes) {
    const openIssue = openIssues.find((issue) => issue.title === flake.issueTitle)?.number;
    const plan = planFlake(flake, openIssue, runUrl);
    if (plan.action === "create") {
      const labelArgs = plan.labels.flatMap((label) => ["--label", label]);
      gh(["issue", "create", "--repo", repo, "--title", plan.title, "--body", plan.body, ...labelArgs]);
      console.log(`Created: ${plan.title}`);
      continue;
    }
    gh(["issue", "comment", String(plan.number), "--repo", repo, "--body", plan.body]);
    console.log(`Commented on #${plan.number}: ${flake.issueTitle}`);
  }
}

if (process.argv[1]?.endsWith("flaky-tests.ts")) await main();
