// fixer.yml copies this file from main and runs it on its own, so it must not import other files from the repo.

export const MAX_ATTEMPTS = 3;
export const LOG_TAIL_LINES = 200;
export const ESCALATED_MARKER = "<!-- fixer-escalated -->";
const REQUIRED_CHECKS = ["test", "e2e"];
const PASSING_CONCLUSIONS = ["success", "skipped", "neutral"];
const ATTEMPT_MARKER = /<!-- fixer-sha: (\S+) -->/;
const ANSWERED_MARKER = /<!-- fixer-review: (\S+) -->/;
const E2E_TEST_NAME = /\[[a-z]+\] › [^ ]+\.spec\.ts:[0-9]+:[0-9]+ › [^%\n]+/g;
const FENCE = "```";
const MAX_BUFFER = 256 * 1024 * 1024;

export const CONFLICT = "merge-conflict";
const RECHECKS = 6;
const RECHECK_MS = 10_000;

// GitHub works out `mergeable` a little after a push, and says null until then.
export type Mergeable = "clean" | "conflicting" | "unknown";
export type PullRequest = {
  number: number;
  state: string;
  author: string;
  branch: string;
  sha: string;
  body: string;
  labels: string[];
  fromFork: boolean;
  mergeable: Mergeable;
};
export type CheckRun = { name: string; status: string; conclusion: string | null };
export type ReviewStatus = { state: "pending" | "success" | "failure" | "error"; description: string | null };
export type Comment = { id: number; author: string; body: string };
export type Trigger = { kind: "manual" } | { kind: "automatic"; sha: string } | { kind: "main-moved" };
export type DecideInput = { pr: PullRequest; trigger: Trigger; bot: string; checks: CheckRun[]; review: ReviewStatus | null; comments: Comment[] };
export type Decision =
  | { action: "skip"; reason: string }
  | { action: "recheck"; reason: string }
  | { action: "escalate"; comment: string }
  | { action: "fix"; failed: string[]; attempt: number; latestReview: Comment | null };
export type Attempt = { number: number; summary: string; runUrl: string; sha: string; bodyHash: string; review: string };
export type BranchState = { sha: string; bodyHash: string };

type PastAttempt = { sha: string; review: string };

export function reviewKey(review: Comment | null): string {
  return review === null ? "none" : String(review.id);
}

function history(comments: Comment[], bot: string): { attempts: PastAttempt[]; latestReview: Comment | null } {
  const attempts: PastAttempt[] = [];
  let latestReview: Comment | null = null;
  for (const comment of comments) {
    const isEscalation = comment.body.includes(ESCALATED_MARKER);
    if (comment.author !== bot || isEscalation) continue;
    const sha = ATTEMPT_MARKER.exec(comment.body)?.[1];
    if (sha === undefined) {
      latestReview = comment;
      continue;
    }
    // Attempts from before the review marker answered the review posted just before them.
    const review = ANSWERED_MARKER.exec(comment.body)?.[1] ?? reviewKey(latestReview);
    attempts.push({ sha, review });
  }
  return { attempts, latestReview };
}

function isFailure(run: CheckRun): boolean {
  return !PASSING_CONCLUSIONS.includes(run.conclusion ?? "");
}

function reviewErrorComment(situation: string, description: string | null): string {
  return [
    `${situation} The reviewer couldn't review this commit:`,
    `> ${description ?? "No reason given."}`,
    "Rerun the Reviewer workflow on this pull request. If the review then fails, remove `needs-human` so the fixer picks it up again.",
    ESCALATED_MARKER,
  ].join("\n\n");
}

function nextAttempt(failed: string[], pr: PullRequest, bot: string, comments: Comment[], review: ReviewStatus | null): Decision {
  const { attempts, latestReview } = history(comments, bot);
  const isTried = attempts.some((attempt) => attempt.sha === pr.sha && attempt.review === reviewKey(latestReview));
  if (isTried && review?.state === "error") {
    return { action: "escalate", comment: reviewErrorComment("The fixer already tried this commit, and nothing will run again on its own.", review.description) };
  }
  if (isTried) return { action: "skip", reason: "Already tried this commit since the latest review." };
  if (attempts.length >= MAX_ATTEMPTS) {
    return { action: "escalate", comment: `The fixer tried ${attempts.length} times and ${failed.join(" ")} still fail. Over to a human.\n\n${ESCALATED_MARKER}` };
  }
  return { action: "fix", failed, attempt: attempts.length + 1, latestReview };
}

export function decide({ pr, trigger, bot, checks, review, comments }: DecideInput): Decision {
  const isFactoryPr = pr.state === "open" && pr.author === bot && pr.branch.startsWith("factory/issue-") && !pr.fromFork;
  if (!isFactoryPr) return { action: "skip", reason: "Not an open factory pull request." };
  if (trigger.kind === "automatic" && trigger.sha !== pr.sha) return { action: "skip", reason: `Stale run for ${trigger.sha}, head is ${pr.sha}.` };
  const isParked = trigger.kind !== "manual" && pr.labels.includes("needs-human");
  if (isParked) return { action: "skip", reason: "Waiting for a human." };

  if (pr.mergeable === "unknown") return { action: "recheck", reason: "GitHub hasn't worked out yet whether it merges with main." };
  // A conflict stops the checks from running again, so it comes before waiting for them.
  if (pr.mergeable === "conflicting") return nextAttempt([CONFLICT], pr, bot, comments, review);
  if (trigger.kind === "main-moved") return { action: "skip", reason: "Merges cleanly with main." };

  const runs = checks.filter((run) => REQUIRED_CHECKS.includes(run.name));
  const hasEveryCheck = REQUIRED_CHECKS.every((name) => runs.some((run) => run.name === name));
  const areChecksDone = hasEveryCheck && runs.every((run) => run.status === "completed");
  if (!areChecksDone || review === null || review.state === "pending") return { action: "skip", reason: "Checks still running." };

  const failedChecks = REQUIRED_CHECKS.filter((name) => runs.some((run) => run.name === name && isFailure(run)));
  const failed = review.state === "failure" ? [...failedChecks, "factory/review"] : failedChecks;
  const isReviewError = review.state === "error";
  if (failed.length === 0 && isReviewError) {
    return { action: "escalate", comment: reviewErrorComment("`test` and `e2e` didn't fail, so the fixer has nothing to fix.", review.description) };
  }
  if (failed.length === 0) return { action: "skip", reason: "Nothing failed." };
  return nextAttempt(failed, pr, bot, comments, review);
}

export function failingE2eTests(log: string): string[] {
  const names = [...log.matchAll(E2E_TEST_NAME)].map((match) => match[0].replace(/ ─.*$/, "").replace(/ +$/, ""));
  return [...new Set(names)].sort();
}

function tail(log: string): string {
  return log.trimEnd().split("\n").slice(-LOG_TAIL_LINES).join("\n");
}

export function contextFile(failed: string[], latestReview: Comment | null, ciLog: string | null): string {
  const sections = [`# Failing: ${failed.join(" ")}`];
  if (failed.includes(CONFLICT)) {
    sections.push(
      "## Conflict with main",
      "The branch no longer merges cleanly with `main`, so no check will run again. Run `git fetch origin main` and `git merge origin/main`, resolve each conflict keeping what both sides meant, and commit the merge. Then run `npm run typecheck` and `npm test`, and push to the same branch. Never force-push.",
    );
  }
  if (failed.includes("factory/review")) sections.push("## Latest review", latestReview?.body ?? "No review comment found.");
  if (ciLog !== null && failed.includes("e2e")) sections.push("## Failing e2e tests", failingE2eTests(ciLog).join("\n") || "No test names found in the log.");
  if (ciLog !== null) sections.push(`## Failed CI log (last ${LOG_TAIL_LINES} lines)`, `${FENCE}\n${tail(ciLog)}\n${FENCE}`);
  return `${sections.join("\n\n")}\n`;
}

export function attemptComment(attempt: Attempt, now: BranchState): { body: string; isStuck: boolean } {
  const isStuck = now.sha === attempt.sha && now.bodyHash === attempt.bodyHash;
  const stuckNote = isStuck ? ["Nothing changed on the branch or in the description, so no check will run again. Over to a human."] : [];
  const markers = `<!-- fixer-sha: ${attempt.sha} -->\n<!-- fixer-review: ${attempt.review} -->`;
  const body = [`Fixer attempt ${attempt.number} of ${MAX_ATTEMPTS}.`, attempt.summary, ...stuckNote, `Run: ${attempt.runUrl}`, markers].join("\n\n");
  return { body, isStuck };
}

declare const process: { argv: string[]; env: Record<string, string | undefined>; exitCode?: number };

type Gh = (...args: string[]) => string;
type Hash = (text: string) => string;

const PULL_FIELDS = [
  '{number, state, author: .user.login, branch: .head.ref, sha: .head.sha, body: (.body // ""), labels: [.labels[].name],',
  'fromFork: ((.head.repo.full_name // "") != .base.repo.full_name),',
  'mergeable: (if .mergeable == null then "unknown" elif .mergeable then "clean" else "conflicting" end)}',
].join(" ");

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}

function jsonLines<T>(text: string): T[] {
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as T);
}

function fetchPull(gh: Gh, repo: string, number: string): PullRequest {
  return JSON.parse(gh("api", `repos/${repo}/pulls/${number}`, "--jq", PULL_FIELDS)) as PullRequest;
}

// The list leaves out `mergeable`, so callers fetch each pull request again.
function openPullNumbers(gh: Gh, repo: string, branch: string | null): string[] {
  const head = branch === null ? "" : `&head=${required("GITHUB_REPOSITORY_OWNER")}:${branch}`;
  const numbers = gh("api", `repos/${repo}/pulls?state=open&per_page=100${head}`, "--jq", '.[] | select(.head.ref | startswith("factory/issue-")) | .number');
  return numbers.split("\n").filter(Boolean);
}

function handToHuman(gh: Gh, repo: string, pr: string): void {
  gh("pr", "edit", pr, "--repo", repo, "--add-label", "needs-human", "--add-assignee", required("GITHUB_REPOSITORY_OWNER"));
}

function failedCiLog(gh: Gh, repo: string, sha: string, failed: string[]): string | null {
  const hasFailedCi = failed.some((name) => REQUIRED_CHECKS.includes(name));
  if (!hasFailedCi) return null;
  const run = gh("run", "list", "--repo", repo, "--workflow", "ci.yml", "--commit", sha, "--json", "databaseId", "--jq", ".[0].databaseId // empty").trim();
  if (!run) return null;
  try {
    return gh("run", "view", run, "--repo", repo, "--log-failed");
  } catch (error) {
    console.error(error);
    return "Couldn't fetch the failed CI log.";
  }
}

async function decideCommand(gh: Gh, hash: Hash): Promise<void> {
  const repo = required("REPO");
  const bot = required("BOT");
  const inputPr = process.env.INPUT_PR ?? "";
  const isPushToMain = process.env.EVENT_NAME === "push";
  const trigger: Trigger = inputPr ? { kind: "manual" } : isPushToMain ? { kind: "main-moved" } : { kind: "automatic", sha: required("EVENT_SHA") };
  const numbers = inputPr ? [inputPr] : openPullNumbers(gh, repo, isPushToMain ? null : required("BRANCH"));
  if (numbers.length === 0) console.log("No open factory pull request.");

  // One fix per run, so a push to main resolves the first conflicting pull request and the next push gets the rest.
  for (const number of numbers) {
    const { pr, decision } = await decideOne(gh, repo, number, trigger, bot);
    console.log(`#${pr.number}: ${decision.action === "skip" || decision.action === "recheck" ? decision.reason : decision.action}`);
    if (decision.action === "skip" || decision.action === "recheck") continue;
    if (decision.action === "escalate") {
      handToHuman(gh, repo, String(pr.number));
      gh("pr", "comment", String(pr.number), "--repo", repo, "--body", decision.comment);
      console.log("Handed over to a human.");
      continue;
    }
    await writeFixOutputs(gh, hash, repo, pr, decision);
    return;
  }
}

async function decideOne(gh: Gh, repo: string, number: string, trigger: Trigger, bot: string): Promise<{ pr: PullRequest; decision: Decision }> {
  const { setTimeout } = await import("node:timers/promises");
  for (let look = 1; ; look++) {
    const pr = fetchPull(gh, repo, number);
    const checks = jsonLines<CheckRun>(gh("api", "--paginate", `repos/${repo}/commits/${pr.sha}/check-runs?per_page=100`, "--jq", ".check_runs[] | {name, status, conclusion}"));
    const statuses = jsonLines<ReviewStatus>(gh("api", `repos/${repo}/commits/${pr.sha}/status`, "--jq", '.statuses[] | select(.context == "factory/review") | {state, description}'));
    const comments = jsonLines<Comment>(gh("api", "--paginate", `repos/${repo}/issues/${pr.number}/comments?per_page=100`, "--jq", ".[] | {id, author: .user.login, body}"));
    const decision = decide({ pr, trigger, bot, checks, review: statuses[0] ?? null, comments });
    if (decision.action !== "recheck" || look >= RECHECKS) return { pr, decision };
    await setTimeout(RECHECK_MS);
  }
}

async function writeFixOutputs(gh: Gh, hash: Hash, repo: string, pr: PullRequest, decision: Extract<Decision, { action: "fix" }>): Promise<void> {
  const fs = await import("node:fs");
  const context = `${required("RUNNER_TEMP")}/fix-context.md`;
  fs.writeFileSync(context, contextFile(decision.failed, decision.latestReview, failedCiLog(gh, repo, pr.sha, decision.failed)));
  const outputs = {
    pr: pr.number,
    branch: pr.branch,
    sha: pr.sha,
    body_hash: hash(pr.body),
    review: reviewKey(decision.latestReview),
    failed: decision.failed.join(" "),
    attempt: decision.attempt,
    context,
  };
  const lines = Object.entries(outputs).map(([name, value]) => `${name}=${value}\n`);
  fs.appendFileSync(required("GITHUB_OUTPUT"), lines.join(""));
}

function reportCommand(gh: Gh, hash: Hash): void {
  const repo = required("REPO");
  const pr = required("PR");
  const attempt: Attempt = {
    number: Number(required("ATTEMPT")),
    summary: required("SUMMARY"),
    runUrl: required("RUN_URL"),
    sha: required("SHA"),
    bodyHash: required("BODY_HASH"),
    review: required("REVIEW"),
  };
  const now: BranchState = {
    sha: gh("api", `repos/${repo}/git/ref/heads/${required("BRANCH")}`, "--jq", ".object.sha").trim(),
    bodyHash: hash(fetchPull(gh, repo, pr).body),
  };
  const { body, isStuck } = attemptComment(attempt, now);
  if (isStuck) handToHuman(gh, repo, pr);
  gh("pr", "comment", pr, "--repo", repo, "--body", body);
}

async function main(): Promise<void> {
  const { execFileSync } = await import("node:child_process");
  const { createHash } = await import("node:crypto");
  const gh: Gh = (...args) => execFileSync("gh", args, { encoding: "utf8", maxBuffer: MAX_BUFFER });
  const hash: Hash = (text) => createHash("sha256").update(text).digest("hex");
  const command = process.argv[2];
  if (command === "decide") return decideCommand(gh, hash);
  if (command === "report") return reportCommand(gh, hash);
  console.error("Usage: node scripts/fixer.ts decide|report");
  process.exitCode = 1;
}

if (process.argv[1]?.endsWith("fixer.ts")) await main();
