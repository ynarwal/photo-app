import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { SPEC_SECONDS } from "../e2e/spec-seconds.ts";

export type Part = { number: number; of: number };

export function parsePart(arg: string | undefined): Part {
  const match = /^--shard=(\d+)\/(\d+)$/.exec(arg ?? "");
  const part = { number: Number(match?.[1]), of: Number(match?.[2]) };
  const isInRange = part.number >= 1 && part.number <= part.of;
  if (!isInRange) throw new Error(`Expected --shard=<part>/<parts>, such as --shard=3/10, but got ${arg ?? "nothing"}.`);
  return part;
}

function median(values: number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 1;
}

export function secondsOf(specs: string[], known = SPEC_SECONDS): number {
  const typical = median(Object.values(known));
  return specs.reduce((sum, spec) => sum + (known[spec] ?? typical), 0);
}

// Neighbours in the alphabet are often slow together (iPhone, Safari, viewer), so each group of neighbours is dealt one to a part, slowest to the part with least to do.
export function dealSpecs(parts: number, specs: string[], known = SPEC_SECONDS): string[][] {
  const seconds = (spec: string) => secondsOf([spec], known);
  const sorted = [...specs].sort();
  const groups = Array.from({ length: Math.ceil(sorted.length / parts) }, (_, index) =>
    sorted.slice(index * parts, (index + 1) * parts).sort((a, b) => seconds(b) - seconds(a)),
  );
  const unevenness = (group: string[]) => seconds(group[0]!) - seconds(group.at(-1)!);
  groups.sort((a, b) => unevenness(b) - unevenness(a));

  const dealt: string[][] = Array.from({ length: parts }, () => []);
  for (const group of groups) {
    const leastBusyFirst = [...dealt].sort((a, b) => secondsOf(a, known) - secondsOf(b, known));
    group.forEach((spec, index) => leastBusyFirst[index]!.push(spec));
  }
  return dealt;
}

export function specsIn({ number, of }: Part, specs: string[]): string[] {
  return dealSpecs(of, specs)[number - 1]!;
}

export function allSpecs(): string[] {
  return readdirSync("e2e", { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".spec.ts")).map((file) => `e2e/${file}`);
}

if (import.meta.main) {
  const [shard, ...options] = process.argv.slice(2);
  const specs = specsIn(parsePart(shard), allSpecs());
  if (specs.length === 0) throw new Error("This part has no specs. Are there more parts than spec files?");
  const { status } = spawnSync("npx", ["playwright", "test", ...specs, ...options], { stdio: "inherit" });
  process.exit(status ?? 1);
}
