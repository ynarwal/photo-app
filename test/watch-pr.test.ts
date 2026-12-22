import { describe, expect, it } from "vitest";
import { type Check, messageFor, outcomeOf, type PullRequest } from "../scripts/watch-pr";

const check = (name: string, result: string, startedAt = "2026-01-01T00:00:00Z"): Check => ({ name, result, startedAt });
const open = (checks: Check[], mergeable: PullRequest["mergeable"] = "MERGEABLE"): PullRequest => ({ state: "OPEN", isDraft: false, mergeable, checks });

describe("watching a pull request", () => {
  it("stops once it is merged or closed, whatever its checks say", () => {
    expect(outcomeOf({ ...open([check("test", "FAILURE")]), state: "MERGED" })).toEqual({ kind: "merged" });
    expect(outcomeOf({ ...open([]), state: "CLOSED" })).toEqual({ kind: "closed" });
  });

  it("reports a conflict even when no check has run", () => {
    expect(outcomeOf(open([], "CONFLICTING"))).toEqual({ kind: "conflict" });
  });

  it("keeps waiting while checks run, once all pass, and while GitHub works out whether it conflicts", () => {
    expect(outcomeOf(open([check("test", "SUCCESS"), check("e2e", "")]))).toEqual({ kind: "waiting" });
    expect(outcomeOf(open(["test", "e2e", "guard", "factory/review"].map((name) => check(name, "SUCCESS"))))).toEqual({ kind: "waiting" });
    expect(outcomeOf(open([], "UNKNOWN"))).toEqual({ kind: "waiting" });
  });

  it("names every required check that failed, including the reviewer's status", () => {
    const checks = [check("test", "SUCCESS"), check("e2e", "TIMED_OUT"), check("factory/review", "ERROR")];
    expect(outcomeOf(open(checks))).toEqual({ kind: "failed", checks: ["e2e", "factory/review"] });
  });

  it("ignores a draft's e2e check, which CI fails without running, but no other", () => {
    const draft = { ...open([check("test", "SUCCESS"), check("e2e", "FAILURE")]), isDraft: true };
    expect(outcomeOf(draft)).toEqual({ kind: "waiting" });
    expect(outcomeOf({ ...draft, checks: [check("test", "FAILURE"), check("e2e", "FAILURE")] })).toEqual({ kind: "failed", checks: ["test"] });
  });

  it("goes by a check's latest run", () => {
    const rerunning = [check("test", "", "2026-01-01T00:05:00Z"), check("test", "FAILURE")];
    expect(outcomeOf(open(rerunning))).toEqual({ kind: "waiting" });
  });

  it("says what failed and what to do next", () => {
    expect(messageFor(7, { kind: "failed", checks: ["e2e"] })).toContain("#7 failed: e2e.");
    expect(messageFor(7, { kind: "conflict" })).toContain("merge origin/main");
  });
});
