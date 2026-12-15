// The builder's Claude Code Stop hook (see .claude/builder-settings.json): keeps it working until the type check and tests pass.
// Exit code 2 sends stderr back to Claude and it carries on; any other exit lets it stop.

import { spawnSync } from "node:child_process";
import fs from "node:fs";

export type CheckRun = { command: string; passed: boolean; output: string };
export type Verdict = { exitCode: 0 | 2; message: string };

export const CHECKS = ["npm run typecheck", "npm test"];
export const TAIL_LINES = 40;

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

export function verdict(runs: CheckRun[]): Verdict {
  const failed = runs.find((run) => !run.passed);
  if (!failed) return { exitCode: 0, message: "" };
  const message = [
    `\`${failed.command}\` fails, and both it and the other checks must pass before you finish. Fix it, rerun it, then commit and push.`,
    `Last ${TAIL_LINES} lines of its output:`,
    tail(failed.output, TAIL_LINES),
  ].join("\n\n");
  return { exitCode: 2, message };
}

function run(command: string): CheckRun {
  const result = spawnSync(command, { shell: true, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { command, passed: result.status === 0, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

function main(): void {
  // Claude already kept working once after a block; let it stop so a branch that can't pass doesn't loop.
  if (stopHookActive(fs.readFileSync(0, "utf8"))) return;
  const runs: CheckRun[] = [];
  for (const command of CHECKS) {
    const result = run(command);
    runs.push(result);
    if (!result.passed) break;
  }
  const { exitCode, message } = verdict(runs);
  if (message) console.error(message);
  process.exitCode = exitCode;
}

if (process.argv[1]?.endsWith("builder-stop-hook.ts")) main();
