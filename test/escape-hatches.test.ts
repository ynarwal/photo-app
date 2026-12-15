import { describe, expect, it } from "vitest";
import {
  ceilingProblems,
  checkCeilingsNotRaised,
  codeOnly,
  countEscapeHatches,
  findEscapeHatches,
  SKIPPED_FILE,
  type Ceilings,
  type Git,
} from "../scripts/escape-hatches";

const SOURCE_FILES = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>(["../src/**/*.{ts,tsx}", "!../src/icons.ts", "!../src/fonts.ts", "!../src/**/*.generated.ts"], {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  ).map(([path, source]) => [path.replace(/^\.\.\//, ""), source]),
);

const CEILINGS_JSON = Object.values(import.meta.glob<string>("./escape-hatches.json", { query: "?raw", import: "default", eager: true }))[0] ?? "";
const CEILINGS: Ceilings = JSON.parse(CEILINGS_JSON);

function linesOf(source: string) {
  return findEscapeHatches(source);
}

function fakeGit(main: Ceilings | null, branch: Ceilings, messages = "Add a thing\n"): Git {
  return {
    mergeBase: () => "abc123",
    commitMessages: () => messages,
    ceilingsAt: () => (main === null ? null : JSON.stringify(main)),
    workingCeilings: () => JSON.stringify(branch),
  };
}

describe("escape hatches in src", () => {
  it("scans source files and leaves out icons, fonts and generated files", () => {
    const files = Object.keys(SOURCE_FILES);
    expect(files).toContain("src/index.ts");
    expect(files).not.toContain("src/icons.ts");
    expect(files).not.toContain("src/fonts.ts");
    expect(files.filter((file) => file.endsWith(".generated.ts"))).toEqual([]);
    expect(SKIPPED_FILE.test("src/icons.ts") && SKIPPED_FILE.test("src/fonts.ts") && SKIPPED_FILE.test("src/a.generated.ts")).toBe(true);
    expect(SKIPPED_FILE.test("src/index.ts")).toBe(false);
  });

  it("keeps every file at its ceilings in test/escape-hatches.json, no higher and no lower", () => {
    expect(ceilingProblems(SOURCE_FILES, CEILINGS)).toEqual([]);
  });
});

describe("counting escape hatches", () => {
  it("counts as casts but not as const or import and export renames", () => {
    const source = [
      'import { a as b } from "./a";',
      'import * as all from "./all";',
      'import X, { c as d } from "./c";',
      "export { b as e };",
      "const f = value as Photo;",
      "const g = (await res.json()) as { id: string };",
      "const h = list as string[];",
      'const i = ["a", "b"] as const;',
      "const j = x as unknown as Y;",
      "        Download QR as PNG",
      "<p>Use Print, or Save as PDF.{fold}</p>",
      "const k = (Object.keys(PAPERS) as Paper[]).map(show);",
    ].join("\n");
    expect(linesOf(source)["as-cast"]).toEqual([5, 6, 7, 9, 9, 12]);
  });

  it("counts non-null assertions but not !==, != or !value", () => {
    const source = [
      "const a = map.get(key)!;",
      'const b = document.getElementById("x")!.textContent;',
      "const c = list[0]!.name;",
      "if (a !== b) run();",
      "if (a != b) run();",
      "if (!value) return;",
      "if (!!value && !(a || b)) return;",
      "const d=a!==b;",
    ].join("\n");
    expect(linesOf(source)["non-null-assertion"]).toEqual([1, 2, 3]);
  });

  it("counts typed D1 reads", () => {
    const source = [
      'const a = await db.prepare("SELECT 1").first<{ n: number }>();',
      "const { results } = await stmt.all<Row>();",
      "const rows = await stmt.raw<[number]>();",
      "const plain = await stmt.first();",
    ].join("\n");
    expect(linesOf(source)["unchecked-d1-row"]).toEqual([1, 2, 3]);
  });

  it("counts innerHTML, outerHTML and insertAdjacentHTML writes but not reads", () => {
    const source = [
      "el.innerHTML = markup;",
      "el.innerHTML += more;",
      "el.outerHTML = markup;",
      'el.insertAdjacentHTML("beforeend", markup);',
      "const copy = template.innerHTML;",
      'if (el.innerHTML === "") run();',
    ].join("\n");
    expect(linesOf(source)["html-write"]).toEqual([1, 2, 3, 4]);
  });

  it("counts handlers reading request.formData() or request.json() directly", () => {
    const source = [
      "const form = await request.formData();",
      "const data = await request.json().catch(() => null);",
      "const body = await response.json();",
      "const other = myrequest.json();",
    ].join("\n");
    expect(linesOf(source)["raw-request-body"]).toEqual([1, 2]);
  });

  it("ignores comments, strings, template text and regexes, but not code inside ${}", () => {
    const source = [
      "// value as Photo and map.get(x)!",
      "/* request.json() and el.innerHTML = x */",
      'const a = "such as Photos! el.innerHTML = x";',
      "const b = `Thanks! Save as PDF ${map.get(key)!} done!`;",
      "const c = /as Photo!/g;",
      "const d = `outer ${`inner ${x as Y}`} text!`;",
    ].join("\n");
    const found = linesOf(source);
    expect(found["as-cast"]).toEqual([6]);
    expect(found["non-null-assertion"]).toEqual([4]);
    expect(found["html-write"]).toEqual([]);
    expect(found["raw-request-body"]).toEqual([]);
    expect(codeOnly("a\n`x\ny`\nb").split("\n")).toHaveLength(4);
  });

  it("gives no entry to a file without escape hatches", () => {
    expect(countEscapeHatches({ "src/a.ts": "const a = 1;", "src/b.ts": "const b = c!;" })).toEqual({ "src/b.ts": { "non-null-assertion": 1 } });
  });
});

describe("ceilings", () => {
  const files = { "src/a.ts": "const a = x!;\nconst b = y as Z;\n" };

  it("passes a file at its ceilings, and one with none of a pattern needs no entry", () => {
    expect(ceilingProblems(files, { "src/a.ts": { "non-null-assertion": 1, "as-cast": 1 } })).toEqual([]);
    expect(ceilingProblems({ "src/clean.ts": "const a = 1;" }, {})).toEqual([]);
  });

  it("fails a file over its ceiling, naming the file, pattern, line and what to use instead", () => {
    const problems = ceilingProblems(files, { "src/a.ts": { "as-cast": 1 } });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("src/a.ts has 1 non-null-assertion (lines 1), over its ceiling of 0.");
    expect(problems[0]).toContain("parse function that returns a precise type");
    const html = ceilingProblems({ "src/b.ts": "el.innerHTML = x;" }, {});
    expect(html[0]).toContain("escaping helper");
  });

  it("fails a ceiling higher than the file's count, so the list only moves down", () => {
    expect(ceilingProblems(files, { "src/a.ts": { "non-null-assertion": 2, "as-cast": 1 } })).toEqual([
      "src/a.ts has 1 non-null-assertion, under its ceiling of 2: lower it to 1 in test/escape-hatches.json.",
    ]);
    expect(ceilingProblems(files, { "src/a.ts": { "non-null-assertion": 1, "as-cast": 1, "html-write": 1 } })).toEqual([
      'src/a.ts has 0 html-write, under its ceiling of 1: remove "html-write" from test/escape-hatches.json.',
    ]);
    expect(ceilingProblems({}, { "src/gone.ts": { "as-cast": 1 } })).toEqual([
      "src/gone.ts is in test/escape-hatches.json but isn't a scanned source file: remove it.",
    ]);
  });
});

describe("ceilings never go up compared with main", () => {
  const main: Ceilings = { "src/a.ts": { "as-cast": 2 } };

  it("passes when ceilings stay the same or go down", () => {
    expect(checkCeilingsNotRaised(fakeGit(main, main)).exitCode).toBe(0);
    expect(checkCeilingsNotRaised(fakeGit(main, { "src/a.ts": { "as-cast": 1 } })).exitCode).toBe(0);
    expect(checkCeilingsNotRaised(fakeGit(main, {})).exitCode).toBe(0);
  });

  it("fails when a ceiling goes up or a new one appears", () => {
    const raised = checkCeilingsNotRaised(fakeGit(main, { "src/a.ts": { "as-cast": 3 } }));
    expect(raised.exitCode).toBe(1);
    expect(raised.message).toContain("src/a.ts as-cast: 2 -> 3");
    const added = checkCeilingsNotRaised(fakeGit(main, { "src/a.ts": { "as-cast": 2, "html-write": 1 }, "src/b.ts": { "as-cast": 1 } }));
    expect(added.exitCode).toBe(1);
    expect(added.message).toContain("src/a.ts html-write: 0 -> 1");
    expect(added.message).toContain("src/b.ts as-cast: 0 -> 1");
  });

  it("passes a raised ceiling when a commit has a Ceiling-raised trailer", () => {
    const verdict = checkCeilingsNotRaised(fakeGit(main, { "src/a.ts": { "as-cast": 3 } }, "Add a thing\n\nCeiling-raised: Stripe types need a cast\n"));
    expect(verdict.exitCode).toBe(0);
    expect(verdict.message).toContain("Stripe types need a cast");
  });

  it("skips when main has no ceilings file or origin/main is missing", () => {
    expect(checkCeilingsNotRaised(fakeGit(null, { "src/a.ts": { "as-cast": 9 } })).exitCode).toBe(0);
    expect(checkCeilingsNotRaised({ ...fakeGit(main, main), mergeBase: () => null }).exitCode).toBe(0);
  });
});
