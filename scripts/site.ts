// Sets up or updates a company's site from a folder, as docs/company-sites.md explains.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import type { FolderFile } from "./site-plan.ts";

const DATABASE = "photo-app";
const BUCKET = "photo-app-photos";
const USAGE = "Usage: node scripts/site.ts <folder> [--apply] [--remote]";

// The Worker's code leaves .ts off its imports, which its bundler allows and node doesn't.
registerHooks({
  resolve(specifier, context, nextResolve) {
    const isExtensionless = specifier.startsWith(".") && !/\.[a-z]+$/.test(specifier);
    return nextResolve(isExtensionless ? `${specifier}.ts` : specifier, context);
  },
});
const { currentSiteStatements, parseCurrentSite, parseSiteFolder, planSite } = await import("./site-plan.ts");

function fail(lines: string[]): never {
  for (const line of lines) console.error(line);
  process.exit(1);
}

function wrangler(args: string[]): string {
  const result = spawnSync("npx", ["wrangler", ...args], { encoding: "utf8", stdio: ["inherit", "pipe", "inherit"] });
  if (result.status !== 0) fail([result.stdout, `wrangler ${args.join(" ")} failed.`]);
  return result.stdout;
}

function readFolder(folder: string): Map<string, FolderFile> {
  if (!existsSync(folder)) fail([`${folder} does not exist.`, USAGE]);
  const files = new Map<string, FolderFile>();
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const bytes = readFileSync(join(folder, entry.name));
    files.set(entry.name, { bytes, sha256: createHash("sha256").update(bytes).digest("hex") });
  }
  return files;
}

async function confirmRemote(name: string): Promise<void> {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const typed = await prompt.question(`\nThis writes to the production database and bucket. Type the name the site has now (${name}) to go on: `);
  prompt.close();
  if (typed.trim() !== name) fail(["The name didn't match. Nothing was written."]);
}

const args = process.argv.slice(2);
const flags = args.filter((arg) => arg.startsWith("--"));
const folders = args.filter((arg) => !arg.startsWith("--"));
const hasUnknownFlag = flags.some((flag) => flag !== "--apply" && flag !== "--remote");
const [folder] = folders;
if (hasUnknownFlag || folders.length !== 1 || folder === undefined) fail([USAGE]);
const isApply = flags.includes("--apply");
const target = flags.includes("--remote") ? "--remote" : "--local";

const parsedFolder = parseSiteFolder(readFolder(folder));
if (!parsedFolder.ok) fail([`${folder} has problems, so nothing was written:`, ...parsedFolder.errors.map((error) => `  ${error}`)]);
const site = parsedFolder.value;

const read = wrangler(["d1", "execute", DATABASE, target, "--json", "--command", currentSiteStatements(site).join(" ")]);
const current = parseCurrentSite(site, JSON.parse(read));
if (!current.ok) fail(["Nothing was written:", ...current.errors.map((error) => `  ${error}`)]);

const plan = planSite(site, current.value, Date.now());
const sql = plan.statements.join("\n");
console.log(`\nOn the ${target === "--remote" ? "production" : "local"} database:\n`);
for (const change of plan.changes) console.log(`  ${change}`);
console.log(`\n${sql}\n`);
if (!isApply) {
  console.log("This was a dry run. Add --apply to write it.");
  process.exit(0);
}
if (target === "--remote") await confirmRemote(plan.confirmName);

// The logo, icon and preview image go up first, so the saved theme never names a file that isn't there.
for (const { key, source, contentType } of plan.uploads) {
  wrangler(["r2", "object", "put", `${BUCKET}/${key}`, "--file", join(folder, source), "--content-type", contentType, target]);
}
const sqlFile = join(mkdtempSync(join(tmpdir(), "site-")), "site.sql");
writeFileSync(sqlFile, `${sql}\n`);
wrangler(["d1", "execute", DATABASE, target, "--yes", "--file", sqlFile]);
console.log(`Saved site ${plan.siteId}.`);
