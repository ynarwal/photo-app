import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

export type Check = { name: string; result: string; startedAt: string };
export type PullRequest = { state: "OPEN" | "MERGED" | "CLOSED"; isDraft: boolean; mergeable: "MERGEABLE" | "CONFLICTING" | "UNKNOWN"; checks: Check[] };
export type Outcome =
  | { kind: "waiting" }
  | { kind: "merged" }
  | { kind: "closed" }
  | { kind: "conflict" }
  | { kind: "failed"; checks: string[] };

const REQUIRED_CHECKS = ["test", "e2e", "guard", "factory/review"];
const FAILED_RESULTS = ["FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "STARTUP_FAILURE", "ACTION_REQUIRED"];
const POLL_MS = 60_000;
const GIVE_UP_MS = 3 * 60 * 60_000;

export function outcomeOf(pr: PullRequest): Outcome {
  if (pr.state === "MERGED") return { kind: "merged" };
  if (pr.state === "CLOSED") return { kind: "closed" };
  if (pr.mergeable === "CONFLICTING") return { kind: "conflict" };
  // CI skips the e2e tests on a draft and fails the check, so that alone is nothing to fix.
  const required = pr.isDraft ? REQUIRED_CHECKS.filter((name) => name !== "e2e") : REQUIRED_CHECKS;
  const failed = required.filter((name) => FAILED_RESULTS.includes(latestResult(pr.checks, name)));
  return failed.length > 0 ? { kind: "failed", checks: failed } : { kind: "waiting" };
}

function latestResult(checks: Check[], name: string): string {
  const runs = checks.filter((check) => check.name === name).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return runs.at(-1)?.result ?? "";
}

export function messageFor(number: number, outcome: Exclude<Outcome, { kind: "waiting" }>): string {
  switch (outcome.kind) {
    case "merged":
      return `#${number} merged. Nothing left to do.`;
    case "closed":
      return `#${number} was closed without merging. Stop and tell the owner.`;
    case "conflict":
      return `#${number} conflicts with main. Pull the branch, merge origin/main, resolve, test, push, then start this watcher again.`;
    case "failed":
      return `#${number} failed: ${outcome.checks.join(", ")}. Pull the branch, fix the cause, test, push, then start this watcher again.`;
  }
}

// A check run has a name and conclusion; a commit status such as factory/review has a context and state.
const PR_SHAPE = `{state, isDraft, mergeable, checks: [.statusCheckRollup[] | {name: (.name // .context), result: (.conclusion // .state // ""), startedAt: (.startedAt // "")}]}`;

function readPullRequest(number: number): PullRequest {
  return JSON.parse(execFileSync("gh", ["pr", "view", String(number), "--json", "state,isDraft,mergeable,statusCheckRollup", "--jq", PR_SHAPE], { encoding: "utf8" }));
}

async function watch(number: number): Promise<void> {
  readPullRequest(number);
  const giveUpAt = Date.now() + GIVE_UP_MS;
  while (Date.now() < giveUpAt) {
    // Waiting first gives GitHub time to notice a push made just before this started.
    await sleep(POLL_MS);
    try {
      const outcome = outcomeOf(readPullRequest(number));
      if (outcome.kind === "waiting") continue;
      console.log(messageFor(number, outcome));
      process.exitCode = outcome.kind === "merged" ? 0 : 1;
      return;
    } catch (error) {
      console.error(`Could not read #${number}, trying again: ${error}`);
    }
  }
  console.log(`#${number} is still open after 3 hours with nothing failed. Find out what it is waiting for.`);
  process.exitCode = 1;
}

if (import.meta.main) {
  const number = Number(process.argv[2]);
  if (!Number.isInteger(number) || number <= 0) throw new Error("Usage: node scripts/watch-pr.ts <pull request number>");
  await watch(number);
}
