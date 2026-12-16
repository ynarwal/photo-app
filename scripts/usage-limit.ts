declare const process: { argv: string[] };

const TOO_MANY_REQUESTS = 429;

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function hitUsageLimit(executionFile: string | undefined): boolean {
  const entries = parseJson(executionFile ?? "");
  if (!Array.isArray(entries)) return false;
  const lastResult = entries.filter((entry) => entry?.type === "result").at(-1);
  return lastResult?.api_error_status === TOO_MANY_REQUESTS;
}

async function main(): Promise<void> {
  const path = process.argv[2];
  const fs = await import("node:fs");
  const hasFile = path !== undefined && fs.existsSync(path);
  console.log(hitUsageLimit(hasFile ? fs.readFileSync(path, "utf8") : undefined));
}

if (process.argv[1]?.endsWith("usage-limit.ts")) await main();
