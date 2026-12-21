// The builder's and fixer's Claude Code Stop hook (see .github/builder-settings.json): keeps them working until the type check,
// the tests, any e2e specs the branch adds or changes, and the existing specs that request a route the branch changed, pass.
// Exit code 2 sends stderr back to Claude and it carries on; any other exit lets it stop.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export type CheckRun = { command: string; passed: boolean; output: string };
export type Verdict = { exitCode: 0 | 2; message: string };
export type RelatedSpec = { spec: string; route: string; feature: string };

export const CHECKS = ["npm run typecheck", "npm test"];
export const TAIL_LINES = 40;
export const MAX_RELATED_SPECS = 6;
const E2E_SPEC = /^e2e\/[A-Za-z0-9_./-]+\.spec\.ts$/;
const FEATURE_FILE = /^src\/features\/([a-z0-9-]+)\//;
const ROUTE_CALL = /routes\.(?:get|post|put|patch|delete|all)\(\s*["'`]([^"'`]*)["'`]/g;
// A route path shorter than this, like "/" or "/new", says too little about which spec uses it.
const MIN_ROUTE_LENGTH = 5;

export function checksFor(changedFiles: string[], related: RelatedSpec[] = []): string[] {
  const specs = changedFiles.filter((file) => E2E_SPEC.test(file));
  const checks = [...CHECKS];
  if (specs.length) checks.push(playwright(specs), "node scripts/new-tests-fail-on-main.ts --e2e");
  if (related.length) checks.push(playwright(related.map((match) => match.spec)));
  return checks;
}

function playwright(specs: string[]): string {
  return `npx playwright test ${specs.join(" ")} --retries=1 --reporter=list`;
}

// The fixed start of a route's path, with any `${BASE}` prefix and everything from the first parameter dropped:
// `${EVENT_BASE_PATH}/photos/known` gives "/photos/known", "/photos/:id{...}/like" gives "/photos".
export function routeStem(route: string): string {
  const withoutBase = route.replace(/^\$\{[A-Z_]+\}/, "");
  const beforeParameter = withoutBase.split(/\/:|\$\{/)[0] ?? "";
  return beforeParameter.replace(/\/+$/, "");
}

export function routeStems(source: string): string[] {
  const stems = [...source.matchAll(ROUTE_CALL)].map((match) => routeStem(match[1] ?? ""));
  return [...new Set(stems.filter((stem) => stem.length >= MIN_ROUTE_LENGTH))];
}

function requestsRoute(spec: string, stem: string): boolean {
  const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}(?=["'\`?#/])`).test(spec);
}

// Existing specs that request a route of a feature folder the branch changed. `featureSources` holds every file under
// src/features/ and `specSources` every e2e spec, keyed by repo path. Specs the branch already changed are left out.
export function relatedSpecs(changedFiles: string[], featureSources: Record<string, string>, specSources: Record<string, string>): RelatedSpec[] {
  const changedFeatures = new Set(changedFiles.flatMap((file) => FEATURE_FILE.exec(file)?.[1] ?? []));
  const changedSpecs = new Set(changedFiles.filter((file) => E2E_SPEC.test(file)));
  const routes = Object.entries(featureSources).flatMap(([file, source]) => {
    const feature = FEATURE_FILE.exec(file)?.[1];
    if (!feature || !changedFeatures.has(feature)) return [];
    return routeStems(source).map((route) => ({ feature, route }));
  });
  // Longer routes first, so a spec that requests "/photos/delete-by" beats one that only requests "/photos".
  routes.sort((a, b) => b.route.length - a.route.length || a.route.localeCompare(b.route));
  const found: RelatedSpec[] = [];
  for (const spec of Object.keys(specSources).filter((file) => E2E_SPEC.test(file)).sort()) {
    if (changedSpecs.has(spec)) continue;
    const match = routes.find(({ route }) => requestsRoute(specSources[spec] ?? "", route));
    if (match) found.push({ spec, ...match });
  }
  found.sort((a, b) => b.route.length - a.route.length || a.spec.localeCompare(b.spec));
  return found.slice(0, MAX_RELATED_SPECS);
}

export function explainRelated(related: RelatedSpec[]): string {
  if (!related.length) return "";
  const lines = related.map(({ spec, route, feature }) => `- ${spec} requests ${route}, a route of src/features/${feature}/, which this branch changed.`);
  return ["These existing specs ran because of what the branch changed:", ...lines].join("\n");
}

export function stopHookActive(input: string): boolean {
  try {
    const parsed: unknown = JSON.parse(input);
    return typeof parsed === "object" && parsed !== null && "stop_hook_active" in parsed && parsed.stop_hook_active === true;
  } catch {
    return false;
  }
}

export function tail(output: string, lines: number): string {
  return output.trimEnd().split("\n").slice(-lines).join("\n");
}

export function verdict(runs: CheckRun[], why = ""): Verdict {
  const failed = runs.find((run) => !run.passed);
  if (!failed) return { exitCode: 0, message: "" };
  const parts = [`\`${failed.command}\` fails, and every check must pass before you finish. Fix it, rerun it, then commit and push.`];
  if (why) parts.push(why);
  parts.push(`Last ${TAIL_LINES} lines of its output:`, tail(failed.output, TAIL_LINES));
  return { exitCode: 2, message: parts.join("\n\n") };
}

function run(command: string): CheckRun {
  const result = spawnSync(command, { shell: true, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { command, passed: result.status === 0, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

function git(args: string): string {
  const result = spawnSync(`git ${args}`, { shell: true, encoding: "utf8" });
  return result.status === 0 ? result.stdout : "";
}

function changedFiles(): string[] {
  const base = git("merge-base origin/main HEAD").trim();
  if (!base) return [];
  const changed = git(`diff --name-only --diff-filter=AMR ${base}`) + git("ls-files --others --exclude-standard");
  return [...new Set(changed.split("\n").filter(Boolean))];
}

function readTree(dir: string, keep: (file: string) => boolean): Record<string, string> {
  const files = fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).map((file) => path.posix.join(dir, file.split(path.sep).join("/")));
  return Object.fromEntries(files.filter(keep).map((file) => [file, fs.readFileSync(file, "utf8")]));
}

function main(): void {
  // Claude already kept working once after a block; let it stop so a branch that can't pass doesn't loop.
  if (stopHookActive(fs.readFileSync(0, "utf8"))) return;
  const changed = changedFiles();
  const features = readTree("src/features", (file) => /\.tsx?$/.test(file));
  const specs = readTree("e2e", (file) => E2E_SPEC.test(file));
  const related = relatedSpecs(changed, features, specs);
  const relatedCommand = related.length ? playwright(related.map((match) => match.spec)) : "";
  const runs: CheckRun[] = [];
  for (const command of checksFor(changed, related)) {
    const result = run(command);
    runs.push(result);
    if (!result.passed) break;
  }
  const failedRelated = runs.some((result) => !result.passed && result.command === relatedCommand);
  const { exitCode, message } = verdict(runs, failedRelated ? explainRelated(related) : "");
  if (message) console.error(message);
  process.exitCode = exitCode;
}

if (process.argv[1]?.endsWith("builder-stop-hook.ts")) main();
