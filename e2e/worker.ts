import { readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

// One wrangler dev and local database per Playwright worker, so direct SQL can't lock another worker's server.
const FIRST_PORT = 8787;
const FIRST_INSPECTOR_PORT = 9230;
const D1_FILES_DIR = "v3/d1/miniflare-D1DatabaseObject";
const BUSY_TIMEOUT_MS = 5000;

// Safari's engine drops the app's Secure cookies over plain http, so its specs have an https server. Chrome's stay on http: it won't load the service worker from a self-signed one.
export const HTTPS_SERVER = 3;
// Runs the app with a stand-in for R2 beside it, so photos really go straight to storage.
export const STORAGE_SERVER = 4;
const HTTPS_SERVERS = [HTTPS_SERVER, STORAGE_SERVER];

function protocolOf(parallelIndex: number): "http" | "https" {
  return HTTPS_SERVERS.includes(parallelIndex) ? "https" : "http";
}

export function serverUrl(parallelIndex: number): string {
  return `${protocolOf(parallelIndex)}://localhost:${FIRST_PORT + parallelIndex}`;
}

// A stand-in, so a spec can sign a Stripe webhook the way Stripe does.
export const STRIPE_WEBHOOK_SECRET = "whsec_e2e_stub";

// Headers that make the test server treat a visit as coming from another country. Without them it is the US.
export function visitFrom(country: string): Record<string, string> {
  return { "MF-CF-Blob": JSON.stringify({ country, clientAcceptEncoding: "gzip" }) };
}

// Guests can add photos from the day before an event's date, so an event that takes photos is dated today.
export const TODAY = new Date().toISOString().slice(0, 10);
// As the pages write it, like "Fri 15 Jan".
export const TODAY_IN_WORDS = new Date(TODAY).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).replace(",", "");

// Who may open /admin on every test server.
export const ADMIN_EMAIL = "admin@example.com";

// One file, because `wrangler d1 migrations apply` takes about 18 seconds to go through them one at a time.
export function migrateCommand(state: string, sqlFile: string): string {
  return `npx wrangler d1 execute photo-app --local --persist-to ${state} --file ${sqlFile}`;
}

export function serverCommand(parallelIndex: number, flags: string, entry: string): string {
  const state = stateDir(parallelIndex);
  const port = FIRST_PORT + parallelIndex;
  const inspectorPort = FIRST_INSPECTOR_PORT + parallelIndex;
  const siteOrigin = `--define SITE_ORIGIN:'"${serverUrl(parallelIndex)}"'`;
  return `npx wrangler dev ${entry} --local --local-protocol ${protocolOf(parallelIndex)} --port ${port} --inspector-port ${inspectorPort} --persist-to ${state} ${siteOrigin} --var FEATURE_FLAG_PHOTO_LOCATION:on --var STRIPE_WEBHOOK_SECRET:${STRIPE_WEBHOOK_SECRET} --var ADMIN_EMAILS:${ADMIN_EMAIL} ${flags}`;
}

export function stateDir(parallelIndex: number): string {
  return `.wrangler/e2e-${parallelIndex}`;
}

// Every server starts from a copy of this, so the migrations run once.
export const MIGRATED_STATE = ".wrangler/e2e-migrated";
export const MIGRATIONS_FILE = ".wrangler/e2e-migrations.sql";

const PARALLEL_INDEX = Number(process.env.TEST_PARALLEL_INDEX ?? 0);

export const BASE_URL = serverUrl(PARALLEL_INDEX);

// The assistant's card would be in the way of every other host spec, so its own spec has a server with the flag on.
export const ASSISTANT_SERVER = 2;
export const ASSISTANT_URL = serverUrl(ASSISTANT_SERVER);
const ASSISTANT_FLAGS = "--var FEATURE_FLAG_AI:on";

export type TestServer = { index: number; url: string };
export const HTTP_SERVER: TestServer = { index: PARALLEL_INDEX, url: BASE_URL };
export const SAFARI_SERVER: TestServer = { index: HTTPS_SERVER, url: serverUrl(HTTPS_SERVER) };
export const DIRECT_SERVER: TestServer = { index: STORAGE_SERVER, url: serverUrl(STORAGE_SERVER) };

export const STORAGE_URL = DIRECT_SERVER.url.replace("localhost", "127.0.0.1");
const STORAGE_ENTRY = "e2e/storage/worker.ts";
const STORAGE_FLAGS = `--var FEATURE_FLAG_PRESIGNED_URLS:on --var R2_BUCKET_URL:${STORAGE_URL}/photo-app-photos --var R2_ACCESS_KEY_ID:stand-in-key --var R2_SECRET_ACCESS_KEY:stand-in-secret`;

export const SERVERS = [
  { index: 0, flags: "", entry: "" },
  { index: 1, flags: "", entry: "" },
  { index: ASSISTANT_SERVER, flags: ASSISTANT_FLAGS, entry: "" },
  { index: HTTPS_SERVER, flags: "", entry: "" },
  { index: STORAGE_SERVER, flags: STORAGE_FLAGS, entry: STORAGE_ENTRY },
];
// Answers once every server does.
export const SERVERS_READY_PORT = FIRST_PORT + SERVERS.length;

// The app stores a file once per event, so tests that add several photos need files with different bytes.
let distinctCount = 0;
export function distinct(png: Buffer): Buffer {
  distinctCount += 1;
  return Buffer.concat([png, Buffer.from(`-${distinctCount}`)]);
}

function databaseFile(serverIndex: number): string {
  const dir = join(stateDir(serverIndex), D1_FILES_DIR);
  const databases = readdirSync(dir).filter((name) => name.endsWith(".sqlite") && name !== "metadata.sqlite");
  if (databases.length !== 1) throw new Error(`Expected one D1 database file in ${dir}, found: ${databases.join(", ") || "none"}`);
  return join(dir, databases[0]!);
}

// node:sqlite runs only the first statement it is given, so split the way `wrangler d1 execute` does.
function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let inString = false;
  for (const char of sql) {
    if (char === "'") inString = !inString;
    const endsStatement = char === ";" && !inString;
    if (endsStatement) {
      statements.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  statements.push(current);
  return statements.map((statement) => statement.trim()).filter((statement) => statement !== "");
}

export function runSql(sql: string, serverIndex = PARALLEL_INDEX): string {
  const db = new DatabaseSync(databaseFile(serverIndex), { timeout: BUSY_TIMEOUT_MS });
  try {
    db.exec("BEGIN IMMEDIATE");
    const results = splitStatements(sql).map((statement) => ({ results: db.prepare(statement).all(), success: true, meta: { duration: 0 } }));
    db.exec("COMMIT");
    return JSON.stringify(results, null, 2);
  } finally {
    db.close();
  }
}
