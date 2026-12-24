import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { allSpecs, dealSpecs } from "./e2e-part.ts";

const PARTS = 10;
const GB = 1024 ** 3;
// Most parts use about 3 GB, but the one with the Safari specs needs up to 5.5. At its limit Linux kills the browser, which shows up as "Target closed".
const GB_PER_PART = 4;
const GB_LIMIT = 6;
const GB_FOR_OTHERS = 3;
const MOST_AT_ONCE = 5;

export function partsAtOnce(dockerMemoryBytes: number): number {
  const fitting = Math.floor((dockerMemoryBytes / GB - GB_FOR_OTHERS) / GB_PER_PART);
  return Math.min(MOST_AT_ONCE, Math.max(1, fitting));
}

// CI runs the same image, so the browsers and fonts match.
export function imageFor(packageLock: string): string {
  const version: unknown = JSON.parse(packageLock).packages?.["node_modules/@playwright/test"]?.version;
  if (typeof version !== "string") throw new Error("package-lock.json doesn't have a version of @playwright/test.");
  return `mcr.microsoft.com/playwright:v${version}-noble`;
}

// Playwright ends its report with a count of the failed, flaky and passed tests and the names of the first two.
export function endOfReport(log: string): string {
  const lines = log.split("\n");
  const start = lines.findIndex((line) => /^\s+\d+ (failed|flaky|passed)\b/.test(line));
  return start === -1 ? lines.slice(-20).join("\n") : lines.slice(start).join("\n").trimEnd();
}

type Part = { name: string; playwrightArgs: string[] };

function partsFor(specs: string[]): Part[] {
  if (specs.length > 0) return [{ name: "specs", playwrightArgs: specs }];
  return dealSpecs(PARTS, allSpecs()).map((dealt, i) => ({ name: `part ${i + 1} of ${PARTS}`, playwrightArgs: dealt }));
}

function docker(...args: string[]): string {
  return execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function hasVolume(name: string): boolean {
  return docker("volume", "ls", "--quiet", "--filter", `name=^${name}$`) === name;
}

// The packages for Linux differ from the laptop's, so they live in a volume, one for each package-lock.json.
function installPackages(image: string, packageLock: string): string {
  const volume = `photo-app-e2e-${createHash("sha256").update(packageLock).digest("hex").slice(0, 12)}`;
  if (hasVolume(volume)) return volume;
  console.log("Installing the packages for Linux. This happens once for each package-lock.json.");
  try {
    const files = ["package.json", "package-lock.json"].flatMap((file) => ["-v", `${process.cwd()}/${file}:/work/${file}:ro`]);
    execFileSync("docker", ["run", "--rm", ...files, "-v", `${volume}:/work/node_modules`, "-w", "/work", image, "npm", "ci", "--no-audit", "--no-fund"], { stdio: "inherit" });
  } catch (error) {
    if (hasVolume(volume)) docker("volume", "rm", volume);
    throw error;
  }
  return volume;
}

// Every file git knows or would add, so changes that aren't committed yet are tested too.
function packFiles(archive: string): void {
  const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" }).split("\0");
  const files = listed.filter((file) => file !== "" && existsSync(file)).join("\0");
  execFileSync("tar", ["--no-xattrs", "--null", "-T", "-", "-cf", archive], { input: files, env: { ...process.env, COPYFILE_DISABLE: "1" } });
}

// Without CLOUDFLARE_CF_FETCH_ENABLED=false the local server looks up where the laptop is, and shows that country's prices instead of US ones.
async function runPart(part: Part, image: string, volume: string, archive: string, logPath: string): Promise<boolean> {
  const inside = ["bash", "-c", 'tar -xf - && exec npx playwright test --workers=1 --retries=1 --reporter=list "$@"', "e2e", ...part.playwrightArgs];
  const container = spawn(
    "docker",
    ["run", "--rm", "-i", "--init", "--ipc=host", `--memory=${GB_LIMIT}g`, "-e", "CI=1", "-e", "WRANGLER_SEND_METRICS=false", "-e", "CLOUDFLARE_CF_FETCH_ENABLED=false", "-v", `${volume}:/work/node_modules`, "-w", "/work", image, ...inside],
    { stdio: ["pipe", "pipe", "pipe"] },
  );
  const log = createWriteStream(logPath);
  container.stdout.pipe(log, { end: false });
  container.stderr.pipe(log, { end: false });
  const exited = new Promise<number | null>((resolve, reject) => container.on("error", reject).on("close", resolve));
  const [exitCode] = await Promise.all([exited, pipeline(createReadStream(archive), container.stdin)]);
  await new Promise<void>((resolve) => log.end(resolve));
  return exitCode === 0;
}

async function run(specs: string[]): Promise<void> {
  const packageLock = readFileSync("package-lock.json", "utf8");
  const image = imageFor(packageLock);
  const atOnce = partsAtOnce(Number(docker("info", "--format", "{{.MemTotal}}")));
  const volume = installPackages(image, packageLock);
  const folder = mkdtempSync(join(tmpdir(), "photo-app-e2e-"));
  const archive = join(folder, "files.tar");
  packFiles(archive);

  const waiting = partsFor(specs);
  const failed: string[] = [];
  console.log(`Running ${waiting.length === 1 ? "1 part" : `${waiting.length} parts, ${atOnce} at a time`}. Full logs: ${folder}`);
  const worker = async () => {
    for (let part = waiting.shift(); part; part = waiting.shift()) {
      const logPath = join(folder, `${part.name.replaceAll(" ", "-")}.log`);
      const isPassed = await runPart(part, image, volume, archive, logPath);
      if (!isPassed) failed.push(part.name);
      console.log(`${isPassed ? "Passed" : "FAILED"}: ${part.name}\n${endOfReport(readFileSync(logPath, "utf8"))}`);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  rmSync(archive);
  console.log(failed.length === 0 ? "Every end-to-end test passed." : `Failed: ${failed.join(", ")}.`);
  process.exitCode = failed.length === 0 ? 0 : 1;
}

if (import.meta.main) {
  await run(process.argv.slice(2));
}
