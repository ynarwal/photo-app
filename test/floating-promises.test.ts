import { describe, expect, it } from "vitest";

// typescript-eslint's no-floating-promises refuses to run under TypeScript 7, so this scan stands in for it.
const SOURCE_FILES = import.meta.glob<string>(["../src/**/*.{ts,tsx}", "!../src/client/**", "!../src/features/*/client/**", "!../src/icons.ts", "!../src/fonts.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});

const STORAGE_CALL = /\.(run|all|first)\(\)|\.batch\(|PHOTOS\.(put|delete)\(/g;
const OPENERS = "([{";
const CLOSERS = ")]}";

// Walks back from a call to the start of its statement, and says whether the promise is awaited, returned or kept alive.
function isHandled(source: string, callIndex: number): boolean {
  let depth = 0;
  let i = callIndex - 1;
  for (; i >= 0; i--) {
    const char = source[i] ?? "";
    if (CLOSERS.includes(char)) depth++;
    if (!OPENERS.includes(char)) {
      const isStatementEnd = depth === 0 && char === ";";
      const isArrowBody = depth === 0 && source.startsWith("=>", i - 1);
      if (isStatementEnd) break;
      if (isArrowBody) return true;
      continue;
    }
    if (depth > 0) {
      depth--;
      continue;
    }
    if (char === "{") break;
    if (source.slice(0, i + 1).endsWith("waitUntil(")) return true;
  }
  const statement = source.slice(i + 1, callIndex);
  if (/\b(await|return)\b/.test(statement)) return true;
  return isKeptAndAwaitedLater(statement, source.slice(callIndex));
}

function isKeptAndAwaitedLater(statement: string, rest: string): boolean {
  const name = /^\s*(?:const|let)\s+(\w+)\s*=/.exec(statement)?.[1];
  if (name === undefined) return false;
  return new RegExp(`(\\b(await|return)\\b|waitUntil\\()[^;]*\\b${name}\\b`).test(rest);
}

function floatingCalls(file: string, source: string): string[] {
  return [...source.matchAll(STORAGE_CALL)]
    .filter((match) => !isHandled(source, match.index))
    .map((match) => `${file}:${source.slice(0, match.index).split("\n").length} ${match[0]}`);
}

describe("storage promises", () => {
  it("reads the Worker's source files", () => {
    const files = Object.keys(SOURCE_FILES);
    expect(files).toContain("../src/index.ts");
    expect(files.some((file) => file.startsWith("../src/client/"))).toBe(false);
    expect(files.some((file) => /^\.\.\/src\/features\/[^/]+\/client\//.test(file))).toBe(false);
  });

  it("flags a D1 write or R2 put that is never awaited", () => {
    const source = [
      "async function save(env: Env, id: string, body: ArrayBuffer) {",
      "  env.DB.prepare(",
      "    'UPDATE events SET name = ? WHERE id = ?'",
      "  ).bind('x', id).run();",
      "  env.PHOTOS.put(id, body);",
      "  env.DB.batch([env.DB.prepare('SELECT 1')]);",
      "  if (id) env.PHOTOS.delete(id);",
      "  const forgotten = env.PHOTOS.put(id, body);",
      "  console.log(forgotten);",
      "}",
    ].join("\n");
    expect(floatingCalls("save.ts", source)).toEqual([
      "save.ts:4 .run()",
      "save.ts:5 PHOTOS.put(",
      "save.ts:6 .batch(",
      "save.ts:7 PHOTOS.delete(",
      "save.ts:8 PHOTOS.put(",
    ]);
  });

  it("accepts calls that are awaited, returned or passed to waitUntil, across lines", () => {
    const source = [
      "async function save(env: Env, ctx: ExecutionContext, id: string, body: ArrayBuffer) {",
      "  const row = await env.DB",
      "    .prepare('SELECT * FROM events WHERE id = ?')",
      "    .bind(id)",
      "    .first();",
      "  await Promise.all([env.PHOTOS.put(id, body), env.DB.prepare('SELECT 1').all()]);",
      "  ctx.waitUntil(env.PHOTOS.delete(id));",
      "  ctx.waitUntil(Promise.all([env.PHOTOS.delete(id)]));",
      "  const ids = [id].map((key) => env.PHOTOS.delete(key));",
      "  const puts = [",
      "    env.PHOTOS.put(id, body),",
      "  ];",
      "  await Promise.all(puts);",
      "  if (row) {",
      "    return env.DB.batch([",
      "      env.DB.prepare('DELETE FROM events WHERE id = ?').bind(id),",
      "    ]);",
      "  }",
      "  return ids;",
      "}",
    ].join("\n");
    expect(floatingCalls("save.ts", source)).toEqual([]);
  });

  it("finds none in the Worker", () => {
    const found = Object.entries(SOURCE_FILES).flatMap(([file, source]) => floatingCalls(file, source));
    expect(found).toEqual([]);
  });
});
