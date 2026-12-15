// Counts the categories that failed reviews carry in their hidden marker, and returns the ones that keep coming back.
// The planner turns each into an issue asking for a check that catches the problem before review.

export const CATEGORIES = ["test-passes-without-change", "spec-mismatch", "regression", "missing-test", "risky-rule", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export type ReviewComment = { author: string; prNumber: number; prUrl: string; createdAt: string; body: string };
export type KnownIssue = { title: string; state: "open" } | { title: string; state: "closed"; closedAt: string };
export type Hit = { prNumber: number; prUrl: string; createdAt: string; finding: string };
export type Repeat = { category: Category; title: string; hits: Hit[]; evidence: string };

export const WINDOW_DAYS = 30;
export const MIN_HITS = 3;
export const MAX_FINDING = 1500;
export const MAX_QUOTED = 10;
const DAY_MS = 24 * 60 * 60 * 1000;
const MARKER = /<!-- review-categories: ([a-z -]+) -->\s*$/;

function markedCategories(body: string): Set<string> {
  const marker = MARKER.exec(body);
  if (!marker) return new Set();
  return new Set(marker[1]!.trim().split(/\s+/));
}

function finding(body: string): string {
  const text = body.replace(MARKER, "").trim();
  return text.length > MAX_FINDING ? `${text.slice(0, MAX_FINDING)}...` : text;
}

function lastClosedAt(issues: KnownIssue[], title: string): number {
  const closes = issues.flatMap((issue) => (issue.state === "closed" && issue.title === title ? [Date.parse(issue.closedAt)] : []));
  return Math.max(-Infinity, ...closes);
}

function quote(text: string): string {
  return text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}

function evidence(hits: Hit[]): string {
  const pullRequests = [...new Set(hits.map((hit) => `#${hit.prNumber}`))].join(", ");
  const quoted = hits.slice(-MAX_QUOTED).map((hit) => `From #${hit.prNumber}:\n\n${quote(hit.finding)}`);
  return [
    `The reviewer failed ${hits.length} reviews for this in the last ${WINDOW_DAYS} days, on ${pullRequests}.`,
    hits.length > MAX_QUOTED ? `The latest ${MAX_QUOTED} findings:` : "The findings:",
    ...quoted,
  ].join("\n\n");
}

export function reviewRepeats(comments: ReviewComment[], issues: KnownIssue[], bot: string, now: Date): Repeat[] {
  const windowStart = now.getTime() - WINDOW_DAYS * DAY_MS;
  const marked = comments
    .filter((comment) => comment.author === bot)
    .map((comment) => ({ comment, time: Date.parse(comment.createdAt), categories: markedCategories(comment.body) }))
    .sort((a, b) => a.time - b.time);

  const repeats: Repeat[] = [];
  for (const category of CATEGORIES) {
    if (category === "other") continue;
    const title = `Catch ${category} before review`;
    const isOpen = issues.some((issue) => issue.state === "open" && issue.title === title);
    if (isOpen) continue;
    const closedAt = lastClosedAt(issues, title);
    const hits = marked
      .filter(({ time, categories }) => {
        const isRecent = time >= windowStart;
        const isAfterLastClose = time > closedAt;
        return isRecent && isAfterLastClose && categories.has(category);
      })
      .map(({ comment }) => ({ prNumber: comment.prNumber, prUrl: comment.prUrl, createdAt: comment.createdAt, finding: finding(comment.body) }));
    if (hits.length < MIN_HITS) continue;
    repeats.push({ category, title, hits, evidence: evidence(hits) });
  }
  return repeats;
}

declare const process: { argv: string[]; exitCode?: number };

type RawIssue = { author: string; title: string; state: "open" | "closed"; closedAt: string | null };

async function main(): Promise<void> {
  const [repo, bot] = process.argv.slice(2);
  if (!repo || !bot) {
    console.error("Usage: node scripts/review-repeats.ts <owner/repo> <bot login>");
    process.exitCode = 1;
    return;
  }
  const { execFileSync } = await import("node:child_process");
  const ghLines = <T>(path: string, jq: string): T[] =>
    execFileSync("gh", ["api", "--paginate", path, "--jq", jq], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 })
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as T);

  const now = new Date();
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY_MS).toISOString();
  const comments = ghLines<ReviewComment>(
    `repos/${repo}/issues/comments?since=${since}&per_page=100`,
    '.[] | select(.html_url | contains("/pull/")) | {author: .user.login, prNumber: (.issue_url | split("/") | last | tonumber), prUrl: (.html_url | split("#") | first), createdAt: .created_at, body}',
  );
  const owner = repo.split("/")[0];
  const rawIssues = ghLines<RawIssue>(
    `repos/${repo}/issues?state=all&per_page=100`,
    '.[] | select(.pull_request == null and (.title | startswith("Catch "))) | {author: .user.login, title, state, closedAt: .closed_at}',
  );
  const issues = rawIssues
    .filter((issue) => issue.author === bot || issue.author === owner)
    .map((issue): KnownIssue => (issue.state === "closed" && issue.closedAt ? { title: issue.title, state: "closed", closedAt: issue.closedAt } : { title: issue.title, state: "open" }));
  console.log(JSON.stringify(reviewRepeats(comments, issues, bot, now), null, 2));
}

if (process.argv[1]?.endsWith("review-repeats.ts")) await main();
