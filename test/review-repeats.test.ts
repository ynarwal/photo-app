import { describe, expect, it } from "vitest";
import { MAX_FINDING, MAX_QUOTED, reviewRepeats, type KnownIssue, type ReviewComment } from "../scripts/review-repeats";

const BOT = "factory[bot]";
const NOW = new Date("2026-12-16T12:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;

function daysAgo(days: number): string {
  return new Date(NOW.getTime() - days * DAY_MS).toISOString();
}

function review(prNumber: number, categories: string, options: { days?: number; author?: string } = {}): ReviewComment {
  return {
    author: options.author ?? BOT,
    prNumber,
    prUrl: `https://github.com/o/r/pull/${prNumber}`,
    createdAt: daysAgo(options.days ?? 1),
    body: `Verdict: fail\n\nProblem in #${prNumber}.\n\n<!-- review-categories: ${categories} -->`,
  };
}

function titles(comments: ReviewComment[], issues: KnownIssue[] = []): string[] {
  return reviewRepeats(comments, issues, BOT, NOW).map((repeat) => repeat.title);
}

describe("reviewRepeats", () => {
  it("returns a category only once it has three hits", () => {
    expect(titles([review(1, "regression"), review(2, "regression")])).toEqual([]);
    expect(titles([review(1, "regression"), review(2, "regression"), review(3, "regression")])).toEqual(["Catch regression before review"]);
  });

  it("carries the pull requests and quotes their findings without the marker", () => {
    const [repeat] = reviewRepeats([review(3, "missing-test"), review(1, "missing-test", { days: 5 }), review(2, "missing-test", { days: 3 })], [], BOT, NOW);
    expect(repeat!.category).toBe("missing-test");
    expect(repeat!.hits.map((hit) => [hit.prNumber, hit.prUrl])).toEqual([
      [1, "https://github.com/o/r/pull/1"],
      [2, "https://github.com/o/r/pull/2"],
      [3, "https://github.com/o/r/pull/3"],
    ]);
    expect(repeat!.hits[0]!.finding).toBe("Verdict: fail\n\nProblem in #1.");
    expect(repeat!.evidence).toContain("on #1, #2, #3.");
    expect(repeat!.evidence).toContain("From #2:\n\n> Verdict: fail\n> \n> Problem in #2.");
    expect(repeat!.evidence).not.toContain("review-categories");
  });

  it("trims long findings and quotes only the latest ones", () => {
    const long = { ...review(1, "regression", { days: 20 }), body: `${"x".repeat(MAX_FINDING + 50)}\n<!-- review-categories: regression -->` };
    const many = Array.from({ length: MAX_QUOTED + 2 }, (_, i) => review(100 + i, "regression", { days: 10 - i * 0.1 }));
    const [repeat] = reviewRepeats([long, ...many], [], BOT, NOW);
    expect(repeat!.hits[0]!.finding).toBe(`${"x".repeat(MAX_FINDING)}...`);
    expect(repeat!.hits).toHaveLength(MAX_QUOTED + 3);
    expect(repeat!.evidence).toContain(`The latest ${MAX_QUOTED} findings:`);
    expect(repeat!.evidence).not.toContain("From #1:");
    expect(repeat!.evidence).toContain(`From #${100 + MAX_QUOTED + 1}:`);
  });

  it("counts only reviews from the last 30 days", () => {
    const recent = [review(1, "regression", { days: 29 }), review(2, "regression", { days: 2 })];
    expect(titles([...recent, review(3, "regression", { days: 31 })])).toEqual([]);
    expect(titles([...recent, review(3, "regression", { days: 30 })])).toEqual(["Catch regression before review"]);
  });

  it("ignores the other category", () => {
    expect(titles([review(1, "other"), review(2, "other"), review(3, "other")])).toEqual([]);
  });

  it("ignores comments by anyone but the bot, and the bot's comments without a marker", () => {
    const unmarked = { ...review(4, "regression"), body: "Verdict: fail\n\nregression" };
    expect(titles([review(1, "regression"), review(2, "regression"), review(3, "regression", { author: "someone" }), unmarked])).toEqual([]);
  });

  it("reads the marker only at the end of a comment, not one quoted in its text", () => {
    const quoting = { ...review(3, "regression"), body: "Verdict: pass\n\nThe new `<!-- review-categories: regression -->` marker looks right." };
    expect(titles([review(1, "regression"), review(2, "regression"), quoting])).toEqual([]);
  });

  it("skips a title that is already open", () => {
    const comments = [review(1, "regression"), review(2, "regression"), review(3, "regression")];
    expect(titles(comments, [{ title: "Catch regression before review", state: "open" }])).toEqual([]);
    expect(titles(comments, [{ title: "Catch spec-mismatch before review", state: "open" }])).toEqual(["Catch regression before review"]);
  });

  it("counts only reviews after the title's latest close", () => {
    const closed: KnownIssue[] = [
      { title: "Catch regression before review", state: "closed", closedAt: daysAgo(20) },
      { title: "Catch regression before review", state: "closed", closedAt: daysAgo(10) },
    ];
    const beforeClose = [review(1, "regression", { days: 15 }), review(2, "regression", { days: 12 })];
    const afterClose = [review(3, "regression", { days: 8 }), review(4, "regression", { days: 5 })];
    expect(titles([...beforeClose, ...afterClose], closed)).toEqual([]);
    expect(titles([...beforeClose, ...afterClose, review(5, "regression")], closed)).toEqual(["Catch regression before review"]);
  });

  it("counts every category in one marker, each once per comment", () => {
    const comments = [review(1, "regression missing-test regression"), review(2, "missing-test regression"), review(3, "regression missing-test risky-rule")];
    const repeats = reviewRepeats(comments, [], BOT, NOW);
    expect(repeats.map((repeat) => [repeat.category, repeat.hits.length])).toEqual([
      ["regression", 3],
      ["missing-test", 3],
    ]);
  });
});
