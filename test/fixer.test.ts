import { describe, expect, it } from "vitest";
import {
  attemptComment,
  CONFLICT,
  contextFile,
  decide,
  ESCALATED_MARKER,
  failingE2eTests,
  LOG_TAIL_LINES,
  MAX_ATTEMPTS,
  type Attempt,
  type CheckRun,
  type Comment,
  type DecideInput,
} from "../scripts/fixer";

const BOT = "factory[bot]";
const SHA = "abc123";
const OTHER_SHA = "def456";

function check(name: string, conclusion: string | null, status = "completed"): CheckRun {
  return { name, status, conclusion };
}

function input(overrides: Partial<DecideInput> = {}): DecideInput {
  return {
    pr: { number: 7, state: "open", author: BOT, branch: "factory/issue-7", sha: SHA, body: "Closes #7", labels: [], fromFork: false, mergeable: "clean" },
    trigger: { kind: "automatic", sha: SHA },
    bot: BOT,
    checks: [check("test", "success"), check("e2e", "failure")],
    review: { state: "success", description: "Looks fine" },
    comments: [],
    ...overrides,
  };
}

function review(id: number, author = BOT): Comment {
  return { id, author, body: `Verdict: fail\n\nProblem ${id}.\n\n<!-- review-categories: regression -->` };
}

function attempt(overrides: Partial<Attempt> = {}): Attempt {
  return { number: 1, summary: "Fixed the selector.", runUrl: "https://github.com/o/r/actions/runs/1", sha: SHA, bodyHash: "hash-a", review: "none", ...overrides };
}

function attemptBy(id: number, sha: string, answered: string): Comment {
  const { body } = attemptComment(attempt({ sha, review: answered }), { sha: "moved", bodyHash: "hash-a" });
  return { id, author: BOT, body };
}

function oldAttemptBy(id: number, sha: string): Comment {
  return { id, author: BOT, body: `Fixer attempt 1 of 3.\n\nTried.\n\nRun: https://x\n\n<!-- fixer-sha: ${sha} -->` };
}

function reason(decision: ReturnType<typeof decide>): string {
  return decision.action === "skip" ? decision.reason : decision.action;
}

describe("decide", () => {
  it("tries to fix a failed check once test, e2e and the review have finished", () => {
    expect(decide(input())).toEqual({ action: "fix", failed: ["e2e"], attempt: 1, latestReview: null });
  });

  it("waits while a check or the review is still running", () => {
    expect(reason(decide(input({ checks: [check("test", null, "in_progress"), check("e2e", "failure")] })))).toBe("Checks still running.");
    expect(reason(decide(input({ checks: [check("test", "failure")] })))).toBe("Checks still running.");
    expect(reason(decide(input({ review: { state: "pending", description: "Reviewing" } })))).toBe("Checks still running.");
    expect(reason(decide(input({ review: null })))).toBe("Checks still running.");
  });

  it("counts a timed-out or cancelled check as failed", () => {
    expect(decide(input({ checks: [check("test", "success"), check("e2e", "timed_out")] }))).toMatchObject({ action: "fix", failed: ["e2e"] });
    expect(decide(input({ checks: [check("test", "cancelled"), check("e2e", "success")] }))).toMatchObject({ action: "fix", failed: ["test"] });
  });

  it("does nothing when every check passed or was skipped", () => {
    expect(reason(decide(input({ checks: [check("test", "success"), check("e2e", "skipped")] })))).toBe("Nothing failed.");
    expect(reason(decide(input({ checks: [check("test", "neutral"), check("e2e", "success")] })))).toBe("Nothing failed.");
  });

  it("adds a failed review and passes on the latest review comment", () => {
    const decision = decide(input({ review: { state: "failure", description: "Missing test" }, comments: [review(1), attemptBy(2, OTHER_SHA, "1"), review(3)] }));
    expect(decision).toMatchObject({ action: "fix", failed: ["e2e", "factory/review"], attempt: 2 });
    expect(decision.action === "fix" && decision.latestReview?.id).toBe(3);
  });

  it("hands a review error to a human when test and e2e passed", () => {
    const decision = decide(input({ checks: [check("test", "success"), check("e2e", "success")], review: { state: "error", description: "Reviewer did not report back" } }));
    expect(decision.action).toBe("escalate");
    const comment = decision.action === "escalate" ? decision.comment : "";
    expect(comment).toContain("> Reviewer did not report back");
    expect(comment).toContain("Rerun the Reviewer workflow");
    expect(comment).toContain(ESCALATED_MARKER);
    expect(comment).not.toContain("fixer-sha");
  });

  it("still fixes a failed test when the review is error because of it", () => {
    const decision = decide(input({ checks: [check("test", "failure"), check("e2e", "success")], review: { state: "error", description: "Not reviewed: test failed" } }));
    expect(decision).toMatchObject({ action: "fix", failed: ["test"] });
  });

  it("leaves a pull request parked for a human alone, unless the run was started by hand", () => {
    const parked = input().pr;
    const pr = { ...parked, labels: ["factory", "needs-human"] };
    expect(reason(decide(input({ pr })))).toBe("Waiting for a human.");
    expect(decide(input({ pr, trigger: { kind: "manual" } }))).toMatchObject({ action: "fix", failed: ["e2e"] });
  });

  it("skips a run for an older commit", () => {
    expect(reason(decide(input({ trigger: { kind: "automatic", sha: OTHER_SHA } })))).toBe(`Stale run for ${OTHER_SHA}, head is ${SHA}.`);
    expect(decide(input({ trigger: { kind: "manual" } })).action).toBe("fix");
  });

  it("skips pull requests that aren't open factory ones", () => {
    const pr = input().pr;
    const others = [
      { ...pr, author: "stranger" },
      { ...pr, state: "closed" },
      { ...pr, branch: "feature/x" },
    ];
    for (const other of others) expect(reason(decide(input({ pr: other })))).toBe("Not an open factory pull request.");
  });

  it("skips a commit already tried since the latest review", () => {
    const failedReview = { state: "failure" as const, description: "Spec mismatch" };
    expect(reason(decide(input({ review: failedReview, comments: [review(1), attemptBy(2, SHA, "1")] })))).toBe("Already tried this commit since the latest review.");
    expect(reason(decide(input({ comments: [attemptBy(1, SHA, "none")] })))).toBe("Already tried this commit since the latest review.");
  });

  it("hands a tried commit to a human when the reviewer then errored without a new review", () => {
    const erroredReview = { state: "error" as const, description: "Reviewer did not report back" };
    const decision = decide(input({ review: erroredReview, comments: [review(1), attemptBy(2, SHA, "1")] }));
    expect(decision.action).toBe("escalate");
    const comment = decision.action === "escalate" ? decision.comment : "";
    expect(comment).toContain("already tried this commit");
    expect(comment).toContain("> Reviewer did not report back");
    expect(comment).not.toContain("didn't fail");
    expect(comment).toContain(ESCALATED_MARKER);
  });

  it("tries the same commit again after a newer review", () => {
    const failedReview = { state: "failure" as const, description: "Spec mismatch" };
    const decision = decide(input({ review: failedReview, comments: [review(1), attemptBy(2, SHA, "1"), review(3)] }));
    expect(decision).toMatchObject({ action: "fix", attempt: 2 });
    expect(decision.action === "fix" && decision.latestReview?.id).toBe(3);
  });

  it("tries again when a review arrived while the last attempt was still running", () => {
    const failedReview = { state: "failure" as const, description: "Spec mismatch" };
    const decision = decide(input({ review: failedReview, comments: [review(1), review(2), attemptBy(3, SHA, "1")] }));
    expect(decision).toMatchObject({ action: "fix", attempt: 2 });
    expect(decision.action === "fix" && decision.latestReview?.id).toBe(2);
  });

  it("reads an attempt without a review marker as answering the review before it", () => {
    expect(reason(decide(input({ comments: [review(1), oldAttemptBy(2, SHA)] })))).toBe("Already tried this commit since the latest review.");
    expect(decide(input({ comments: [review(1), oldAttemptBy(2, SHA), review(3)] }))).toMatchObject({ action: "fix", attempt: 2 });
  });

  it(`hands the pull request to a human after ${MAX_ATTEMPTS} attempts`, () => {
    const comments = [attemptBy(1, "s1", "none"), attemptBy(2, "s2", "none"), oldAttemptBy(3, "s3")];
    const decision = decide(input({ checks: [check("test", "failure"), check("e2e", "failure")], comments }));
    expect(decision.action).toBe("escalate");
    const comment = decision.action === "escalate" ? decision.comment : "";
    expect(comment).toContain(`tried ${MAX_ATTEMPTS} times and test e2e still fail`);
    expect(comment).toContain(ESCALATED_MARKER);
    expect(comment).not.toContain("fixer-sha");
  });

  it("counts neither its hand-over comments as attempts nor as reviews", () => {
    const handOver = decide(input({ checks: [check("test", "success"), check("e2e", "success")], review: { state: "error", description: "Not reviewed" } }));
    const handOverComment = { id: 3, author: BOT, body: handOver.action === "escalate" ? handOver.comment : "" };
    const comments = [attemptBy(1, "s1", "none"), review(2), handOverComment, attemptBy(4, "s2", "2"), { id: 5, author: BOT, body: `Over to a human.\n\n${ESCALATED_MARKER}` }];
    const decision = decide(input({ comments }));
    expect(decision).toMatchObject({ action: "fix", attempt: 3 });
    expect(decision.action === "fix" && decision.latestReview?.id).toBe(2);
  });

  it("ignores comments from anyone but the bot", () => {
    const comments = [review(1, "stranger"), { id: 2, author: "stranger", body: `<!-- fixer-sha: ${SHA} -->\n<!-- fixer-review: none -->` }];
    expect(decide(input({ comments }))).toEqual({ action: "fix", failed: ["e2e"], attempt: 1, latestReview: null });
  });
});

describe("decide on a conflict with main", () => {
  const passed = [check("test", "success"), check("e2e", "success")];
  const conflicting = { ...input().pr, mergeable: "conflicting" as const };
  const mainMoved = { kind: "main-moved" as const };

  it("resolves a pull request that conflicts with main, even though every check passed", () => {
    expect(decide(input({ pr: conflicting, checks: passed, trigger: mainMoved }))).toEqual({ action: "fix", failed: [CONFLICT], attempt: 1, latestReview: null });
    expect(decide(input({ pr: conflicting, checks: passed }))).toMatchObject({ action: "fix", failed: [CONFLICT] });
  });

  it("resolves #1758 with its branch at b4e05451 and main at 98adb365", () => {
    // git merge-tree b4e05451 98adb365 conflicts in src/features/guestbook/views.tsx, so GitHub says mergeable: false.
    const sha = "b4e05451be7320bd6d54910973633cfa5f004f62";
    const pr = { ...conflicting, number: 1758, branch: "factory/issue-1756", sha, labels: ["factory"] };
    const review = { state: "success" as const, description: "Looks fine" };
    expect(decide(input({ pr, checks: passed, review, trigger: mainMoved }))).toEqual({ action: "fix", failed: [CONFLICT], attempt: 1, latestReview: null });
  });

  it("leaves a pull request that is only behind main to the merge gate", () => {
    expect(reason(decide(input({ checks: passed, trigger: mainMoved })))).toBe("Merges cleanly with main.");
  });

  it("looks again when GitHub hasn't worked out whether it merges", () => {
    const pr = { ...conflicting, mergeable: "unknown" as const };
    expect(decide(input({ pr, checks: passed, trigger: mainMoved })).action).toBe("recheck");
    expect(decide(input({ pr })).action).toBe("recheck");
  });

  it("leaves alone pull requests not made by the factory, or from a fork", () => {
    const others = [
      { ...conflicting, branch: "feature/x" },
      { ...conflicting, author: "stranger" },
      { ...conflicting, fromFork: true },
    ];
    for (const pr of others) expect(reason(decide(input({ pr, checks: passed, trigger: mainMoved })))).toBe("Not an open factory pull request.");
  });

  it("leaves a pull request labelled needs-human alone", () => {
    const pr = { ...conflicting, labels: ["factory", "needs-human"] };
    expect(reason(decide(input({ pr, checks: passed, trigger: mainMoved })))).toBe("Waiting for a human.");
  });

  it(`counts conflicts with the other attempts and hands over after ${MAX_ATTEMPTS}`, () => {
    const comments = [attemptBy(1, "s1", "none"), attemptBy(2, "s2", "none")];
    expect(decide(input({ pr: conflicting, checks: passed, trigger: mainMoved, comments }))).toMatchObject({ action: "fix", attempt: 3 });
    const decision = decide(input({ pr: conflicting, checks: passed, trigger: mainMoved, comments: [...comments, attemptBy(3, "s3", "none")] }));
    expect(decision.action).toBe("escalate");
    expect(decision.action === "escalate" && decision.comment).toContain(`tried ${MAX_ATTEMPTS} times and ${CONFLICT} still fail`);
  });

  it("doesn't try the same conflicting commit twice", () => {
    expect(reason(decide(input({ pr: conflicting, trigger: mainMoved, comments: [attemptBy(1, SHA, "none")] })))).toBe("Already tried this commit since the latest review.");
  });
});

describe("attemptComment", () => {
  it("hands the pull request to a human when nothing changed on the branch or in the description", () => {
    const { body, isStuck } = attemptComment(attempt({ number: 2, review: "41" }), { sha: SHA, bodyHash: "hash-a" });
    expect(isStuck).toBe(true);
    expect(body).toContain(`Fixer attempt 2 of ${MAX_ATTEMPTS}.\n\nFixed the selector.`);
    expect(body).toContain("Over to a human.");
    expect(body).toContain(`<!-- fixer-sha: ${SHA} -->\n<!-- fixer-review: 41 -->`);
    expect(body).not.toContain(ESCALATED_MARKER);
  });

  it("leaves the pull request to the checks when the branch moved", () => {
    const { body, isStuck } = attemptComment(attempt(), { sha: OTHER_SHA, bodyHash: "hash-a" });
    expect(isStuck).toBe(false);
    expect(body).not.toContain("Over to a human.");
    expect(body).toContain(`<!-- fixer-sha: ${SHA} -->`);
  });

  it("leaves the pull request to the reviewer when the description changed", () => {
    const { body, isStuck } = attemptComment(attempt(), { sha: SHA, bodyHash: "hash-b" });
    expect(isStuck).toBe(false);
    expect(body).not.toContain("Over to a human.");
  });

  it("still counts as an attempt when it hands over", () => {
    const { body } = attemptComment(attempt(), { sha: SHA, bodyHash: "hash-a" });
    const decision = decide(input({ trigger: { kind: "manual" }, comments: [{ id: 1, author: BOT, body }] }));
    expect(reason(decision)).toBe("Already tried this commit since the latest review.");
  });
});

const E2E_LOG = [
  "e2e-shard (3)\tRun e2e shard\t2026-12-17T10:00:01.0000000Z ::error file=e2e/guest-upload.spec.ts,title=[phone] › e2e/guest-upload.spec.ts%3A12%3A3 › guest uploads a photo,line=20,col=5::  1) [phone] › e2e/guest-upload.spec.ts:12:3 › guest uploads a photo ──────────────%0A%0A    Error: expect(locator).toBeVisible() failed%0A",
  "e2e-shard (3)\tRun e2e shard\t2026-12-17T10:00:02.0000000Z ::error file=e2e/host.spec.ts,title=[phone] › e2e/host.spec.ts%3A40%3A5 › host page › shows the album,line=44,col=7::  2) [phone] › e2e/host.spec.ts:40:5 › host page › shows the album ─────%0A%0A    Retry #1 ───%0A",
  "e2e-shard (3)\tRun e2e shard\t2026-12-17T10:00:03.0000000Z ::notice title=Playwright Run Summary::  2 failed%0A    [phone] › e2e/guest-upload.spec.ts:12:3 › guest uploads a photo %0A    [phone] › e2e/host.spec.ts:40:5 › host page › shows the album %0A  14 passed (2.1m)",
  "e2e-shard (3)\tRun e2e shard\t2026-12-17T10:00:04.0000000Z ##[error]Process completed with exit code 1.",
].join("\n");

describe("failingE2eTests", () => {
  it("finds each failing test once in a failed CI log", () => {
    expect(failingE2eTests(E2E_LOG)).toEqual(["[phone] › e2e/guest-upload.spec.ts:12:3 › guest uploads a photo", "[phone] › e2e/host.spec.ts:40:5 › host page › shows the album"]);
  });

  it("finds nothing in a log without Playwright failures", () => {
    expect(failingE2eTests("test\tRun tests\tError: Process completed with exit code 1.")).toEqual([]);
  });
});

describe("contextFile", () => {
  it("lists the failing e2e tests and the end of the CI log", () => {
    const longLog = `${E2E_LOG}\n${Array.from({ length: LOG_TAIL_LINES + 5 }, (_, i) => `line ${i}`).join("\n")}\n`;
    const context = contextFile(["e2e"], null, longLog);
    expect(context).toContain("# Failing: e2e\n\n## Failing e2e tests\n\n[phone] › e2e/guest-upload.spec.ts:12:3 › guest uploads a photo\n[phone] › e2e/host.spec.ts:40:5");
    expect(context).toContain(`## Failed CI log (last ${LOG_TAIL_LINES} lines)\n\n\`\`\`\nline 5\n`);
    expect(context).toContain(`line ${LOG_TAIL_LINES + 4}\n\`\`\`\n`);
    expect(context).not.toContain("\nline 4\n");
    expect(context).not.toContain("## Latest review");
  });

  it("says so when the log names no e2e test", () => {
    expect(contextFile(["e2e"], null, "nothing useful")).toContain("## Failing e2e tests\n\nNo test names found in the log.");
  });

  it("quotes the latest review when the review failed, without a CI log", () => {
    expect(contextFile(["factory/review"], review(9), null)).toBe(`# Failing: factory/review\n\n## Latest review\n\n${review(9).body}\n`);
    expect(contextFile(["factory/review"], null, null)).toContain("No review comment found.");
  });

  it("explains how to resolve a conflict with main", () => {
    const context = contextFile([CONFLICT], null, null);
    expect(context).toContain("## Conflict with main");
    expect(context).toContain("git merge origin/main");
    expect(context).toContain("Never force-push.");
  });
});
