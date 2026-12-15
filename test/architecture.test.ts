import { describe, expect, it } from "vitest";
import { checkBaselineNotGrown, type Baseline, type Git } from "../scripts/architecture-baseline";
import { codeOnly } from "../scripts/escape-hatches";

const SERVER_FILES: Files = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>(["../src/**/*.{ts,tsx}", "!../src/client/**"], {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  ).map(([path, source]) => [path.replace(/^\.\.\//, ""), source]),
);

const BASELINE_JSON = Object.values(import.meta.glob<string>("./architecture-baseline.json", { query: "?raw", import: "default", eager: true }))[0] ?? "";
const BASELINE: Baseline = JSON.parse(BASELINE_JSON);

type Files = Record<string, string>;

type Rule =
  | "import-cycle"
  | "storage-outside-queries"
  | "view-uses-server-code"
  | "core-imports-feature"
  | "feature-imports-feature-internals"
  | "registry-out-of-sync"
  | "registry-imported-outside-index";

type Violation = { rule: Rule; file: string; detail: string };

const ENTRY = "src/index.ts";
const REGISTRY = "src/features/index.ts";
const BASELINE_FILE = "test/architecture-baseline.json";

const FIX: Record<Rule, string> = {
  "import-cycle": "Break the cycle: move what both sides need into a file that imports neither, such as one in src/core/",
  "storage-outside-queries": "Move the D1 and R2 calls into the feature's queries.ts",
  "view-uses-server-code": "Keep views.tsx to JSX: let routes.ts load the data and pass it in",
  "core-imports-feature": "Core never imports a feature: move the shared code into src/core/, or use a hook",
  "feature-imports-feature-internals": "Import the other feature only through its index.ts, or use a hook",
  "registry-out-of-sync": `List every folder in src/features/ in ${REGISTRY}, and nothing else`,
  "registry-imported-outside-index": `Only ${ENTRY} imports the registry: take what you need from c.var or a hook`,
};

const IMPORT_PATTERNS = [/^(?:import|export)\s[^;=(]*?\bfrom\s*["']([^"']+)["']/gm, /^import\s*["']([^"']+)["']/gm, /\bimport\(\s*["']([^"']+)["']/g];
const IMPORT_ENDINGS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];
const STORAGE_CALL = /\benv\.DB\b|\.prepare\(|\.batch\(|\benv\.PHOTOS\b/g;
const SERVER_NAME = /\benv\b|\bRequest\b/g;
const QUERIES_OR_ROUTES = /\/(?:queries|routes)\.tsx?$/;
const FEATURE_PATH = /^src\/features\/([^/]+)\//;

function unique(items: string[]): string[] {
  return [...new Set(items)];
}

function relativeSpecifiers(source: string): string[] {
  const specifiers = IMPORT_PATTERNS.flatMap((pattern) => [...source.matchAll(pattern)].map((match) => match[1] ?? ""));
  return specifiers.filter((specifier) => specifier.startsWith("."));
}

function joinPath(fromFile: string, specifier: string): string {
  const parts = fromFile.split("/").slice(0, -1);
  for (const part of specifier.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== ".") parts.push(part);
  }
  return parts.join("/");
}

function resolveImport(fromFile: string, specifier: string, files: Files): string | undefined {
  const base = joinPath(fromFile, specifier);
  return IMPORT_ENDINGS.map((ending) => base + ending).find((path) => path in files);
}

function importsOf(file: string, files: Files): string[] {
  const specifiers = relativeSpecifiers(files[file] ?? "");
  return unique(specifiers.flatMap((specifier) => resolveImport(file, specifier, files) ?? []));
}

function unresolvedImports(files: Files): string[] {
  return Object.entries(files).flatMap(([file, source]) =>
    relativeSpecifiers(source)
      .filter((specifier) => resolveImport(file, specifier, files) === undefined)
      .map((specifier) => `${file} imports "${specifier}", which matches no server file`),
  );
}

function featureName(path: string): string | undefined {
  return FEATURE_PATH.exec(path)?.[1];
}

// The shortest chain of imports that leads from a file back to itself, or undefined when there is none.
function shortestCycle(file: string, graph: Map<string, string[]>): string[] | undefined {
  const cameFrom = new Map<string, string>();
  let frontier = [file];
  while (frontier.length > 0) {
    const next: string[] = [];
    for (const from of frontier) {
      for (const to of graph.get(from) ?? []) {
        if (to === file) return chainBack(file, from, cameFrom);
        if (cameFrom.has(to)) continue;
        cameFrom.set(to, from);
        next.push(to);
      }
    }
    frontier = next;
  }
  return undefined;
}

function chainBack(file: string, last: string, cameFrom: Map<string, string>): string[] {
  const reversed = [file];
  for (let at: string | undefined = last; at !== undefined; at = cameFrom.get(at)) reversed.push(at);
  return reversed.reverse();
}

function importCycles(files: Files): Violation[] {
  const graph = new Map(Object.keys(files).map((file) => [file, importsOf(file, files)]));
  return Object.keys(files).flatMap((file): Violation[] => {
    const cycle = shortestCycle(file, graph);
    if (cycle === undefined) return [];
    return [{ rule: "import-cycle", file, detail: `${file} is in an import cycle: ${cycle.join(" -> ")}` }];
  });
}

function storageOutsideQueries(files: Files): Violation[] {
  return Object.entries(files).flatMap(([file, source]): Violation[] => {
    if (file.endsWith("/queries.ts")) return [];
    const calls = unique([...codeOnly(source).matchAll(STORAGE_CALL)].map((match) => match[0]));
    if (calls.length === 0) return [];
    return [{ rule: "storage-outside-queries", file, detail: `${file} uses ${calls.join(", ")} outside a queries.ts` }];
  });
}

function viewsUsingServerCode(files: Files): Violation[] {
  return Object.entries(files).flatMap(([file, source]): Violation[] => {
    if (!file.endsWith("/views.tsx")) return [];
    const imported = importsOf(file, files).filter((path) => QUERIES_OR_ROUTES.test(path));
    const names = unique([...codeOnly(source).matchAll(SERVER_NAME)].map((match) => match[0]));
    const reasons = [...imported.map((path) => `imports ${path}`), ...names.map((name) => `uses ${name}`)];
    if (reasons.length === 0) return [];
    return [{ rule: "view-uses-server-code", file, detail: `${file} ${reasons.join(", ")}` }];
  });
}

function coreImportingFeatures(files: Files): Violation[] {
  return Object.keys(files).flatMap((file): Violation[] => {
    if (!file.startsWith("src/core/")) return [];
    const features = importsOf(file, files).filter((path) => path.startsWith("src/features/"));
    if (features.length === 0) return [];
    return [{ rule: "core-imports-feature", file, detail: `${file} imports ${features.join(", ")}` }];
  });
}

function featuresImportingFeatureInternals(files: Files): Violation[] {
  return Object.keys(files).flatMap((file): Violation[] => {
    const own = featureName(file);
    if (own === undefined) return [];
    const internals = importsOf(file, files).filter((path) => {
      const other = featureName(path);
      const isOtherFeature = other !== undefined && other !== own;
      return isOtherFeature && path !== `src/features/${other}/index.ts`;
    });
    if (internals.length === 0) return [];
    return [{ rule: "feature-imports-feature-internals", file, detail: `${file} imports ${internals.join(", ")}` }];
  });
}

function registryOutOfSync(files: Files): Violation[] {
  const folders = unique(Object.keys(files).flatMap((path) => featureName(path) ?? []));
  const entrySpecifiers = relativeSpecifiers(files[REGISTRY] ?? "").filter((specifier) => specifier.startsWith("./"));
  const entries = unique(entrySpecifiers.map((specifier) => specifier.split("/")[1] ?? ""));
  const unlisted = folders
    .filter((name) => !entries.includes(name))
    .map((name): Violation => ({ rule: "registry-out-of-sync", file: `src/features/${name}/`, detail: `src/features/${name}/ is missing from ${REGISTRY}` }));
  const orphaned = entries
    .filter((name) => !folders.includes(name))
    .map((name): Violation => ({ rule: "registry-out-of-sync", file: `src/features/${name}/`, detail: `${REGISTRY} lists ${name}, but src/features/${name}/ has no files` }));
  return [...unlisted, ...orphaned];
}

function registryImportedOutsideIndex(files: Files): Violation[] {
  return Object.keys(files).flatMap((file): Violation[] => {
    const importsRegistry = importsOf(file, files).includes(REGISTRY);
    if (file === ENTRY || !importsRegistry) return [];
    return [{ rule: "registry-imported-outside-index", file, detail: `${file} imports the feature registry ${REGISTRY}` }];
  });
}

function findViolations(files: Files): Violation[] {
  return [
    ...importCycles(files),
    ...storageOutsideQueries(files),
    ...viewsUsingServerCode(files),
    ...coreImportingFeatures(files),
    ...featuresImportingFeatureInternals(files),
    ...registryOutOfSync(files),
    ...registryImportedOutsideIndex(files),
  ];
}

// A violation the baseline doesn't list, or a baseline entry with no violation left behind it.
function baselineProblems(violations: Violation[], baseline: Baseline): string[] {
  const isListed = (violation: Violation) => baseline[violation.rule]?.includes(violation.file) ?? false;
  const unlisted = violations.filter((violation) => !isListed(violation)).map((violation) => `${violation.detail}. ${FIX[violation.rule]}. See "${violation.rule}" in docs/architecture.md.`);
  const stale = Object.entries(baseline).flatMap(([rule, listed]) =>
    listed
      .filter((file) => !violations.some((violation) => violation.rule === rule && violation.file === file))
      .map((file) => `${file} no longer breaks ${rule}: remove it from "${rule}" in ${BASELINE_FILE}.`),
  );
  return [...unlisted, ...stale];
}

describe("architecture of src", () => {
  it("reads the server files and leaves out the browser code", () => {
    const files = Object.keys(SERVER_FILES);
    expect(files).toContain("src/index.ts");
    expect(files.filter((file) => file.startsWith("src/client/"))).toEqual([]);
  });

  it("resolves every relative import between server files", () => {
    expect(unresolvedImports(SERVER_FILES)).toEqual([]);
  });

  it(`keeps to the rules, apart from the entries in ${BASELINE_FILE}`, () => {
    expect(baselineProblems(findViolations(SERVER_FILES), BASELINE)).toEqual([]);
  });
});

describe("reading imports", () => {
  it("finds static, type, re-export, side-effect and dynamic imports, across lines", () => {
    const source = [
      'import { a } from "./a";',
      "import {",
      "  b,",
      "  c,",
      '} from "../b";',
      'import type { D } from "./d";',
      'export { e } from "./e";',
      'export * from "./f";',
      'import "./g";',
      'type H = typeof import("./h");',
      'import { Hono } from "hono";',
      '// import { x } from "./commented";',
    ].join("\n");
    expect(relativeSpecifiers(source)).toEqual(["./a", "../b", "./d", "./e", "./f", "./g", "./h"]);
  });

  it("resolves a path with or without .ts, .tsx or /index.ts, and reports one that matches no file", () => {
    const files = {
      "src/pages/landing.ts": 'import { a } from "../a";\nimport { b } from "./b";\nimport { c } from "../features/c";\nimport { d } from "./missing";',
      "src/a.ts": "",
      "src/pages/b.tsx": "",
      "src/features/c/index.ts": "",
    };
    expect(importsOf("src/pages/landing.ts", files)).toEqual(["src/a.ts", "src/pages/b.tsx", "src/features/c/index.ts"]);
    expect(unresolvedImports(files)).toEqual(['src/pages/landing.ts imports "./missing", which matches no server file']);
  });
});

describe("import-cycle", () => {
  it("flags every file in a cycle, with the shortest loop through it", () => {
    const files = {
      "src/a.ts": 'import { b } from "./b";',
      "src/b.ts": 'import type { C } from "./c";',
      "src/c.ts": 'export { a } from "./a";',
      "src/d.ts": 'import { a } from "./a";',
      "src/self.ts": 'import { self } from "./self";',
    };
    expect(importCycles(files)).toEqual([
      { rule: "import-cycle", file: "src/a.ts", detail: "src/a.ts is in an import cycle: src/a.ts -> src/b.ts -> src/c.ts -> src/a.ts" },
      { rule: "import-cycle", file: "src/b.ts", detail: "src/b.ts is in an import cycle: src/b.ts -> src/c.ts -> src/a.ts -> src/b.ts" },
      { rule: "import-cycle", file: "src/c.ts", detail: "src/c.ts is in an import cycle: src/c.ts -> src/a.ts -> src/b.ts -> src/c.ts" },
      { rule: "import-cycle", file: "src/self.ts", detail: "src/self.ts is in an import cycle: src/self.ts -> src/self.ts" },
    ]);
  });

  it("passes imports that only go one way", () => {
    expect(importCycles({ "src/a.ts": 'import { b } from "./b";', "src/b.ts": 'import { c } from "./c";', "src/c.ts": "" })).toEqual([]);
  });
});

describe("storage-outside-queries", () => {
  it("flags D1 and R2 calls outside a queries.ts, but not in comments or strings", () => {
    const files = {
      "src/a.ts": "const row = await env.DB.prepare(sql).first();",
      "src/b.ts": "await c.env.PHOTOS.put(key, body);\nawait db.batch(statements);",
      "src/features/x/queries.ts": "await env.DB.prepare(sql).run();",
      "src/c.ts": '// env.DB.prepare( in a comment\nconst text = "env.PHOTOS";',
    };
    expect(storageOutsideQueries(files).map((violation) => violation.detail)).toEqual([
      "src/a.ts uses env.DB, .prepare( outside a queries.ts",
      "src/b.ts uses env.PHOTOS, .batch( outside a queries.ts",
    ]);
  });
});

describe("view-uses-server-code", () => {
  it("flags a views.tsx that imports queries or routes, or uses env or Request", () => {
    const files = {
      "src/features/x/views.tsx": 'import { load } from "./queries";\nimport { app } from "./routes";\nexport const Page = (props: { env: Env }) => <p>{props.env.NAME}</p>;',
      "src/features/x/queries.ts": "",
      "src/features/x/routes.ts": "",
      "src/features/y/views.tsx": "export const Page = (props: { request: Request }) => <p>Hi</p>;",
      "src/features/z/views.tsx": 'import { when } from "./format";\nexport const Page = () => <p>{when(1)}</p>;',
      "src/features/z/format.ts": "",
      "src/features/z/routes.ts": 'import { load } from "./queries";\nconst env = c.env;',
    };
    expect(viewsUsingServerCode(files).map((violation) => violation.detail)).toEqual([
      "src/features/x/views.tsx imports src/features/x/queries.ts, imports src/features/x/routes.ts, uses env",
      "src/features/y/views.tsx uses Request",
    ]);
  });
});

describe("core-imports-feature", () => {
  it("flags a core file that imports a feature, even through its index.ts", () => {
    const files = {
      "src/core/layout.tsx": 'import { card } from "../features/guestbook/views";\nimport { html } from "./html";',
      "src/core/page.tsx": 'import { guestbook } from "../features/guestbook";',
      "src/core/html.ts": "",
      "src/features/guestbook/index.ts": "",
      "src/features/guestbook/views.tsx": 'import { html } from "../../core/html";',
    };
    expect(coreImportingFeatures(files).map((violation) => violation.file)).toEqual(["src/core/layout.tsx", "src/core/page.tsx"]);
  });
});

describe("feature-imports-feature-internals", () => {
  it("flags a feature that reaches past another feature's index.ts, but not its own files", () => {
    const files = {
      "src/features/gallery/routes.ts": 'import { guestbook } from "../guestbook";\nimport { list } from "../guestbook/queries";\nimport { page } from "./views";',
      "src/features/gallery/views.tsx": "",
      "src/features/guestbook/index.ts": 'import { routes } from "./routes";',
      "src/features/guestbook/routes.ts": "",
      "src/features/guestbook/queries.ts": "",
    };
    expect(featuresImportingFeatureInternals(files)).toEqual([
      {
        rule: "feature-imports-feature-internals",
        file: "src/features/gallery/routes.ts",
        detail: "src/features/gallery/routes.ts imports src/features/guestbook/queries.ts",
      },
    ]);
  });
});

describe("registry-out-of-sync", () => {
  it("flags a feature folder missing from the registry and a registry entry with no folder", () => {
    const files = {
      "src/features/index.ts": 'import type { Feature } from "../core/feature";\nimport { guestbook } from "./guestbook";\nimport { slideshow } from "./slideshow/index";',
      "src/core/feature.ts": "",
      "src/features/guestbook/index.ts": "",
      "src/features/gallery/index.ts": "",
    };
    expect(registryOutOfSync(files).map((violation) => violation.detail)).toEqual([
      "src/features/gallery/ is missing from src/features/index.ts",
      "src/features/index.ts lists slideshow, but src/features/slideshow/ has no files",
    ]);
  });

  it("passes when there are no features yet", () => {
    expect(registryOutOfSync({ "src/index.ts": "" })).toEqual([]);
  });
});

describe("registry-imported-outside-index", () => {
  it("flags any file but src/index.ts that imports the registry", () => {
    const files = {
      "src/index.ts": 'import { FEATURES } from "./features";',
      "src/features/index.ts": "",
      "src/host.tsx": 'import { FEATURES } from "./features/index";',
    };
    expect(registryImportedOutsideIndex(files).map((violation) => violation.file)).toEqual(["src/host.tsx"]);
  });
});

describe("baseline", () => {
  const violations: Violation[] = [
    { rule: "import-cycle", file: "src/a.ts", detail: "src/a.ts is in an import cycle: src/a.ts -> src/b.ts -> src/a.ts" },
    { rule: "storage-outside-queries", file: "src/b.ts", detail: "src/b.ts uses env.DB outside a queries.ts" },
  ];

  it("passes violations that the baseline lists", () => {
    expect(baselineProblems(violations, { "import-cycle": ["src/a.ts"], "storage-outside-queries": ["src/b.ts"] })).toEqual([]);
  });

  it("fails a violation the baseline doesn't list, naming the rule and the fix", () => {
    expect(baselineProblems(violations, { "import-cycle": ["src/a.ts"] })).toEqual([
      `src/b.ts uses env.DB outside a queries.ts. Move the D1 and R2 calls into the feature's queries.ts. See "storage-outside-queries" in docs/architecture.md.`,
    ]);
  });

  it("fails an entry that is no longer needed, so the baseline only shrinks", () => {
    const baseline = { "import-cycle": ["src/a.ts", "src/gone.ts"], "storage-outside-queries": ["src/b.ts", "src/a.ts"] };
    expect(baselineProblems(violations, baseline)).toEqual([
      'src/gone.ts no longer breaks import-cycle: remove it from "import-cycle" in test/architecture-baseline.json.',
      'src/a.ts no longer breaks storage-outside-queries: remove it from "storage-outside-queries" in test/architecture-baseline.json.',
    ]);
  });
});

function fakeGit(main: Baseline | null, branch: Baseline, messages = "Add a thing\n"): Git {
  return {
    mergeBase: () => "abc123",
    commitMessages: () => messages,
    baselineAt: () => (main === null ? null : JSON.stringify(main)),
    workingBaseline: () => JSON.stringify(branch),
  };
}

describe("the baseline never gains entries compared with main", () => {
  const main: Baseline = { "import-cycle": ["src/a.ts", "src/b.ts"] };

  it("passes when the baseline stays the same or shrinks", () => {
    expect(checkBaselineNotGrown(fakeGit(main, main)).exitCode).toBe(0);
    expect(checkBaselineNotGrown(fakeGit(main, { "import-cycle": ["src/a.ts"] })).exitCode).toBe(0);
    expect(checkBaselineNotGrown(fakeGit(main, {})).exitCode).toBe(0);
  });

  it("fails when a rule gains an entry, even with a Baseline-moved trailer", () => {
    const grown = { "import-cycle": ["src/a.ts", "src/b.ts", "src/c.ts"], "storage-outside-queries": ["src/a.ts"] };
    const verdict = checkBaselineNotGrown(fakeGit(main, grown, "Move a\n\nBaseline-moved: src/c.ts\n"));
    expect(verdict.exitCode).toBe(1);
    expect(verdict.message).toContain("import-cycle: 2 -> 3");
    expect(verdict.message).toContain("storage-outside-queries: 0 -> 1");
  });

  it("fails an entry that swaps one file for another, unless a commit has a Baseline-moved trailer", () => {
    const moved = { "import-cycle": ["src/a.ts", "src/core/b.ts"] };
    const failed = checkBaselineNotGrown(fakeGit(main, moved));
    expect(failed.exitCode).toBe(1);
    expect(failed.message).toContain("import-cycle: src/core/b.ts");
    const explained = checkBaselineNotGrown(fakeGit(main, moved, "Move b into core\n\nBaseline-moved: src/b.ts to src/core/b.ts\n"));
    expect(explained.exitCode).toBe(0);
    expect(explained.message).toContain("src/b.ts to src/core/b.ts");
  });

  it("skips when main has no baseline or origin/main is missing", () => {
    expect(checkBaselineNotGrown(fakeGit(null, { "import-cycle": ["src/z.ts"] })).exitCode).toBe(0);
    expect(checkBaselineNotGrown({ ...fakeGit(main, main), mergeBase: () => null }).exitCode).toBe(0);
  });
});
