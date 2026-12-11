import { execFileSync } from "node:child_process";

// One wrangler dev and local database per Playwright worker, so direct SQL can't lock another worker's server.
const FIRST_PORT = 8787;
const FIRST_INSPECTOR_PORT = 9230;

export function serverUrl(parallelIndex: number): string {
  return `http://localhost:${FIRST_PORT + parallelIndex}`;
}

export function serverCommand(parallelIndex: number): string {
  const state = stateDir(parallelIndex);
  const port = FIRST_PORT + parallelIndex;
  const inspectorPort = FIRST_INSPECTOR_PORT + parallelIndex;
  return `npx wrangler d1 migrations apply photo-app --local --persist-to ${state} && npx wrangler dev --port ${port} --inspector-port ${inspectorPort} --persist-to ${state}`;
}

function stateDir(parallelIndex: number): string {
  return `.wrangler/e2e-${parallelIndex}`;
}

const PARALLEL_INDEX = Number(process.env.TEST_PARALLEL_INDEX ?? 0);

export const BASE_URL = serverUrl(PARALLEL_INDEX);

// The app stores a file once per event, so tests that add several photos need files with different bytes.
let distinctCount = 0;
export function distinct(png: Buffer): Buffer {
  distinctCount += 1;
  return Buffer.concat([png, Buffer.from(`-${distinctCount}`)]);
}

export function runSql(sql: string): string {
  return execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--persist-to", stateDir(PARALLEL_INDEX), "--json", "--command", sql], { encoding: "utf8" });
}
