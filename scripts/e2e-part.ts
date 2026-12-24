import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

export type Part = { number: number; of: number };

export function parsePart(arg: string | undefined): Part {
  const match = /^--shard=(\d+)\/(\d+)$/.exec(arg ?? "");
  const part = { number: Number(match?.[1]), of: Number(match?.[2]) };
  const isInRange = part.number >= 1 && part.number <= part.of;
  if (!isInRange) throw new Error(`Expected --shard=<part>/<parts>, such as --shard=3/10, but got ${arg ?? "nothing"}.`);
  return part;
}

// Dealt out in turn. Playwright's own --shard cuts the alphabet into blocks, and the slow specs (iPhone, Safari, video) sit side by side in it.
export function specsIn({ number, of }: Part, specs: string[]): string[] {
  return [...specs].sort().filter((_, index) => index % of === number - 1);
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
