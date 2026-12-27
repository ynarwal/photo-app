import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { expiryForNewDatesSql, expiryMovesSql, KEPT_FOR_DATE_SQL, keptUntilSql } from "../src/core/event";
import { IS_PHOTO_SQL, LIKE_COUNT_SQL } from "../src/core/photos";
import { approvedVisibleSql, gridVisibleSql, othersSharedSql, ownPhotoSql, SHARED_SQL } from "../src/core/reveal";

const SOURCE_FILES = import.meta.glob<string>(["../src/**/*.{ts,tsx}", "!../src/icons.ts", "!../src/fonts.ts", "!../src/**/*.generated.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});

// prepare() calls whose SQL is built at runtime, so this test can't compile them. This number only goes down.
const MAX_RUNTIME_SQL = 24;
const MAX_PARAMETERS = 21;
const WRONG_BINDINGS = "Wrong number of parameter bindings";

type Statement = { file: string; line: number; sql: string };
type Found = { statements: Statement[]; runtime: Statement[] };

const PREPARE = ".prepare(";

function lineAt(source: string, index: number): number {
  return source.slice(0, index).split("\n").length;
}

function skipSpace(source: string, index: number): number {
  let at = index;
  while (/\s/.test(source[at] ?? "")) at++;
  return at;
}

// Calls to the visibility rule with literal placeholders are expanded, so statements built from it still compile here.
const RULE_CALL = /\$\{(gridVisibleSql|approvedVisibleSql)\("(\?\d+)", "(\?\d+)"\)\}/g;
const RULES = { gridVisibleSql, approvedVisibleSql };
const GUEST_RULE_CALL = /\$\{(ownPhotoSql|othersSharedSql)\("(\?\d+)"\)\}/g;
const GUEST_RULES = { ownPhotoSql, othersSharedSql };
const EXPIRY_CALL = /\$\{(keptUntilSql|expiryMovesSql|expiryForNewDatesSql)\("(plan|\?\d+)"\)\}/g;
const EXPIRY_RULES = { keptUntilSql, expiryMovesSql, expiryForNewDatesSql };

function expandRules(raw: string): string {
  const expanded = raw.replace(RULE_CALL, (_, name: keyof typeof RULES, everyone: string, guestId: string) => RULES[name](everyone, guestId));
  const guestExpanded = expanded.replace(GUEST_RULE_CALL, (_, name: keyof typeof GUEST_RULES, guestId: string) => GUEST_RULES[name](guestId));
  const expiryExpanded = guestExpanded.replace(EXPIRY_CALL, (_, name: keyof typeof EXPIRY_RULES, plan: string) => EXPIRY_RULES[name](plan));
  return expiryExpanded.replaceAll("${SHARED_SQL}", SHARED_SQL).replaceAll("${KEPT_FOR_DATE_SQL}", KEPT_FOR_DATE_SQL).replaceAll("${LIKE_COUNT_SQL}", LIKE_COUNT_SQL).replaceAll("${IS_PHOTO_SQL}", IS_PHOTO_SQL);
}

function readLiteral(source: string, start: number): { text: string; end: number } | null {
  const quote = source[start];
  if (quote !== '"' && quote !== "`") return null;
  let at = start + 1;
  while (at < source.length && source[at] !== quote) at += source[at] === "\\" ? 2 : 1;
  const raw = quote === "`" ? expandRules(source.slice(start + 1, at)) : source.slice(start + 1, at);
  const hasSubstitution = quote === "`" && raw.includes("${");
  if (hasSubstitution) return null;
  const text = quote === '"' ? JSON.parse(`"${raw}"`) : raw.replace(/\\(.)/g, "$1");
  return { text, end: at + 1 };
}

function findStatements(file: string, source: string): Found {
  const found: Found = { statements: [], runtime: [] };
  let index = source.indexOf(PREPARE);
  while (index !== -1) {
    const argument = skipSpace(source, index + PREPARE.length);
    const line = lineAt(source, argument);
    const literal = readLiteral(source, argument);
    const next = literal ? source[skipSpace(source, literal.end)] : undefined;
    const isWholeArgument = next === ")" || next === ",";
    if (literal && isWholeArgument) found.statements.push({ file, line, sql: literal.text });
    else found.runtime.push({ file, line, sql: source.slice(argument, argument + 80) });
    index = source.indexOf(PREPARE, index + 1);
  }
  return found;
}

function findAll(files: Record<string, string>): Found {
  const all = Object.entries(files).map(([file, source]) => findStatements(file.replace(/^\.\.\//, ""), source));
  return { statements: all.flatMap((found) => found.statements), runtime: all.flatMap((found) => found.runtime) };
}

// D1 refuses a statement until it has as many bindings as parameters, but only after SQLite has compiled it.
async function compileError(sql: string): Promise<string | null> {
  let message = "";
  for (let bindings = 0; bindings <= MAX_PARAMETERS; bindings++) {
    try {
      await env.DB.prepare(`EXPLAIN ${sql}`)
        .bind(...Array(bindings).fill(null))
        .all();
      return null;
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
      if (!message.includes(WRONG_BINDINGS)) return message;
    }
  }
  return message;
}

async function problems(statements: Statement[]): Promise<string[]> {
  const found: string[] = [];
  for (const statement of statements) {
    const error = await compileError(statement.sql);
    if (error) found.push(`${statement.file}:${statement.line}: ${error}`);
  }
  return found;
}

describe("SQL statements in src", () => {
  const { statements, runtime } = findAll(SOURCE_FILES);

  it("finds the literal statements", () => {
    expect(statements.length).toBeGreaterThan(100);
    expect(statements.some((statement) => statement.file === "src/features/host-home/queries.ts" && statement.sql.startsWith("INSERT INTO events"))).toBe(true);
  });

  it("compiles every literal statement against the migrated schema", async () => {
    expect(await problems(statements)).toEqual([]);
  });

  it(`skips at most ${MAX_RUNTIME_SQL} statements built at runtime`, () => {
    const where = runtime.map((statement) => `${statement.file}:${statement.line}`);
    expect(runtime.length, `runtime SQL at:\n${where.join("\n")}`).toBeLessThanOrEqual(MAX_RUNTIME_SQL);
    expect(runtime.length, `only ${runtime.length} now, so lower MAX_RUNTIME_SQL`).toBe(MAX_RUNTIME_SQL);
  });

  it("names the file, line and SQLite's error for a misspelt column", async () => {
    const source = 'const a = 1;\nawait env.DB.prepare(\n  "SELECT nmae FROM events WHERE id = ?",\n).bind(1).first();\n';
    const found = findStatements("src/fake.ts", source);
    const reported = await problems(found.statements);
    expect(reported).toHaveLength(1);
    expect(reported[0]).toMatch(/^src\/fake\.ts:3: .*no such column: nmae/);
  });

  it("passes a valid statement", async () => {
    const source = "env.DB.prepare(`SELECT id, name\n  FROM events WHERE id = ?`).bind(1);";
    const found = findStatements("src/fake.ts", source);
    expect(found.statements).toHaveLength(1);
    expect(await problems(found.statements)).toEqual([]);
  });

  it("compiles a statement that uses the visibility rule with literal placeholders", async () => {
    const source = 'env.DB.prepare(`SELECT id FROM photos WHERE event_id = ?1 AND ${approvedVisibleSql("?2", "?3")}`);\nenv.DB.prepare(`SELECT id FROM photos WHERE ${gridVisibleSql(a, "?2")}`);';
    const found = findStatements("src/fake.ts", source);
    expect(found.statements.map((statement) => statement.line)).toEqual([1]);
    expect(found.runtime.map((statement) => statement.line)).toEqual([2]);
    expect(await problems(found.statements)).toEqual([]);
  });

  it("compiles a statement that uses a one-guest rule with a literal placeholder", async () => {
    const source = 'env.DB.prepare(`SELECT COUNT(*) FROM photos WHERE event_id = ?1 AND ${othersSharedSql("?2")} AND ${ownPhotoSql("?2")}`);';
    const found = findStatements("src/fake.ts", source);
    expect(found.statements).toHaveLength(1);
    expect(await problems(found.statements)).toEqual([]);
  });

  it("compiles a statement that uses the shared-photo rule", async () => {
    const source = "env.DB.prepare(`SELECT id FROM photos WHERE event_id = ? AND ${SHARED_SQL}`);";
    const found = findStatements("src/fake.ts", source);
    expect(found.statements).toHaveLength(1);
    expect(await problems(found.statements)).toEqual([]);
  });

  it("counts substitutions, ternaries and concatenation as runtime SQL", () => {
    const source = [
      "env.DB.prepare(`SELECT ${COLUMNS} FROM events`);",
      'env.DB.prepare(up ? "SELECT 1" : "SELECT 2");',
      'env.DB.prepare("SELECT " + column);',
      "env.DB.prepare(sql);",
    ].join("\n");
    const found = findStatements("src/fake.ts", source);
    expect(found.statements).toEqual([]);
    expect(found.runtime.map((statement) => statement.line)).toEqual([1, 2, 3, 4]);
  });
});
