import { describe, expect, it } from "vitest";
import { codeOnly } from "../scripts/escape-hatches";

const SERVER_FILES: Files = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>(["../src/**/*.{ts,tsx}", "!../src/client/**", "!../src/features/*/client/**"], {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  ).map(([path, source]) => [path.replace(/^\.\.\//, ""), source]),
);

// Fonts, images and built browser scripts that the Worker imports as files. Only the paths are read.
const IMPORTED_FILES = Object.keys(import.meta.glob(["../public/fonts/*.woff2", "../images/*.png", "../src/core/client-scripts/*.txt"])).map((path) => path.replace("../", ""));
const BROWSER_FILES = import.meta.glob<string>(["../src/client/**/*.ts", "../src/features/*/client/**/*.ts"], { query: "?raw", import: "default", eager: true });
const TEST_FILES = import.meta.glob<string>("./**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });
const BROWSER_AND_TEST_FILES: Files = Object.fromEntries([
  ...Object.entries(BROWSER_FILES).map(([path, source]) => [path.replace(/^\.\.\//, ""), source]),
  ...Object.entries(TEST_FILES).map(([path, source]) => [path.replace(/^\.\//, "test/"), source]),
]);

type Files = Record<string, string>;

type Rule =
  | "import-cycle"
  | "storage-outside-queries"
  | "view-uses-server-code"
  | "core-imports-feature"
  | "feature-imports-feature-internals"
  | "registry-out-of-sync"
  | "registry-imported-outside-index"
  | "pure-module-uses-browser-global"
  | "pure-module-untested"
  | "feature-client-imports-feature-client";

type Violation = { rule: Rule; file: string; detail: string };

const ENTRY = "src/index.ts";
const REGISTRY = "src/features/index.ts";

const FIX: Record<Rule, string> = {
  "import-cycle": "Break the cycle: move what both sides need into a file that imports neither, such as one in src/core/",
  "storage-outside-queries": "Move the D1 and R2 calls into the feature's queries.ts",
  "view-uses-server-code": "Keep views.tsx to JSX: let routes.ts load the data and pass it in",
  "core-imports-feature": "Core never imports a feature: move the shared code into src/core/, or use a hook",
  "feature-imports-feature-internals": "Import the other feature only through its index.ts, or use a hook",
  "registry-out-of-sync": `List every folder in src/features/ in ${REGISTRY}, and nothing else`,
  "registry-imported-outside-index": `Only ${ENTRY} imports the registry: take what you need from c.var or a hook`,
  "pure-module-uses-browser-global": "Pass the value in from the caller, or move the file into the dom/ folder beside it without the _",
  "pure-module-untested": "Import it from a unit test in test/ that checks what it decides, or move it into the dom/ folder beside it if it only wires up the page",
  "feature-client-imports-feature-client": "Move what both features use into src/client/, which every feature's browser code may import",
};

const IMPORT_PATTERNS = [/^(?:import|export)\s[^;=(]*?\bfrom\s*["']([^"']+)["']/gm, /^import\s*["']([^"']+)["']/gm, /\bimport\(\s*["']([^"']+)["']/g];
const IMPORT_ENDINGS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];
const STORAGE_CALL = /\benv\.DB\b|\.prepare\(|\.batch\(|\benv\.PHOTOS\b/g;
const SERVER_NAME = /\benv\b|\bRequest\b/g;
const QUERIES_OR_ROUTES = /\/(?:queries|routes)\.tsx?$/;
const FEATURE_PATH = /^src\/features\/([^/]+)\//;
const FEATURE_CLIENT_PATH = /^src\/features\/([^/]+)\/client\//;
const PURE_MODULE = /^src\/(?:features\/[^/]+\/)?client\/_[^/]+\.ts$/;
const BROWSER_GLOBALS = [
  "self", "document", "window", "navigator", "location", "history", "screen", "visualViewport",
  "localStorage", "sessionStorage", "indexedDB",
  "matchMedia", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame",
  "innerWidth", "innerHeight", "scrollX", "scrollY", "scrollTo", "devicePixelRatio",
  "alert", "confirm", "prompt",
  "Image", "Audio", "Worker", "XMLHttpRequest", "MediaRecorder", "OffscreenCanvas", "createImageBitmap",
  "MutationObserver", "IntersectionObserver", "ResizeObserver",
];
const BROWSER_GLOBAL = new RegExp(String.raw`(?<![\w$.])(?:${BROWSER_GLOBALS.join("|")})(?![\w$]|\??:)`, "g");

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

function unresolvedImports(files: Files, importedFiles: string[] = []): string[] {
  return Object.entries(files).flatMap(([file, source]) =>
    relativeSpecifiers(source)
      .filter((specifier) => !importedFiles.includes(joinPath(file, specifier)))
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

function declaresOwn(code: string, name: string): boolean {
  return new RegExp(String.raw`\b(?:const|let|var)\s+${name}\b|[(,]\s*${name}\s*\??:`).test(code);
}

function pureModulesUsingBrowserGlobals(files: Files): Violation[] {
  return Object.entries(files).flatMap(([file, source]): Violation[] => {
    if (!PURE_MODULE.test(file)) return [];
    const code = codeOnly(source);
    const names = unique([...code.matchAll(BROWSER_GLOBAL)].map((match) => match[0]));
    const globals = names.filter((name) => !declaresOwn(code, name));
    if (globals.length === 0) return [];
    return [{ rule: "pure-module-uses-browser-global", file, detail: `${file} uses ${globals.join(", ")}` }];
  });
}

function pureModulesWithoutTest(files: Files): Violation[] {
  const tested = Object.keys(files)
    .filter((file) => file.startsWith("test/"))
    .flatMap((file) => importsOf(file, files));
  return Object.keys(files).flatMap((file): Violation[] => {
    const isUntested = PURE_MODULE.test(file) && !tested.includes(file);
    if (!isUntested) return [];
    return [{ rule: "pure-module-untested", file, detail: `${file} isn't imported by any file in test/` }];
  });
}

function featureClientsImportingFeatureClients(files: Files): Violation[] {
  return Object.keys(files).flatMap((file): Violation[] => {
    const own = FEATURE_CLIENT_PATH.exec(file)?.[1];
    if (own === undefined) return [];
    const others = importsOf(file, files).filter((path) => {
      const other = FEATURE_CLIENT_PATH.exec(path)?.[1];
      return other !== undefined && other !== own;
    });
    if (others.length === 0) return [];
    return [{ rule: "feature-client-imports-feature-client", file, detail: `${file} imports ${others.join(", ")}` }];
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

function findBrowserViolations(files: Files): Violation[] {
  return [...pureModulesUsingBrowserGlobals(files), ...pureModulesWithoutTest(files), ...featureClientsImportingFeatureClients(files)];
}

function ruleProblems(violations: Violation[]): string[] {
  return violations.map((violation) => `${violation.detail}. ${FIX[violation.rule]}. See "${violation.rule}" in docs/architecture.md.`);
}

describe("architecture of src", () => {
  it("reads the server files and leaves out the browser code", () => {
    const files = Object.keys(SERVER_FILES);
    expect(files).toContain("src/index.ts");
    expect(files.filter((file) => file.startsWith("src/client/"))).toEqual([]);
    expect(files.filter((file) => FEATURE_CLIENT_PATH.test(file))).toEqual([]);
  });

  it("resolves every relative import between server files", () => {
    expect(unresolvedImports(SERVER_FILES, IMPORTED_FILES)).toEqual([]);
  });

  it("keeps to every rule, with no exceptions", () => {
    expect(ruleProblems(findViolations(SERVER_FILES))).toEqual([]);
  });
});

describe("architecture of src/client", () => {
  it("reads the browser code and the tests", () => {
    const files = Object.keys(BROWSER_AND_TEST_FILES);
    expect(files).toContain("src/features/event-page/client/_flight.ts");
    expect(files).toContain("src/client/dom/busy.ts");
    expect(files).toContain("src/features/guestbook/client/guestbook.ts");
    expect(files).toContain("test/flight.test.ts");
  });

  it("keeps every _ module pure and tested, and each feature's browser code out of the others', with no exceptions", () => {
    expect(ruleProblems(findBrowserViolations(BROWSER_AND_TEST_FILES))).toEqual([]);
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

  it("accepts an imported font or image only when the file exists", () => {
    const files = { "src/index.ts": 'import a from "../fonts/a.woff2";\nimport b from "../fonts/b.woff2";' };
    expect(unresolvedImports(files, ["fonts/a.woff2"])).toEqual(['src/index.ts imports "../fonts/b.woff2", which matches no server file']);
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

describe("pure-module-uses-browser-global", () => {
  it("flags a top-level _ module in src/client that uses a browser global, but not in comments, strings, properties or its own names", () => {
    const files = {
      "src/client/_a.ts": "export const here = () => document.title + location.href + self.origin;",
      "src/client/_b.ts": "export function width(wide: boolean): number {\n  return new Image().width + (wide ? innerWidth : 0);\n}",
      "src/client/_c.ts": [
        "// reads window.innerWidth",
        'const text = "document";',
        "type Place = { history: string[] };",
        "export const longSide = (screen: { width: number }, page: { location: string }) => screen.width + page.location.length;",
        "const navigator = { online: true };",
      ].join("\n"),
      "src/client/dom/d.ts": "document.title = text;",
      "src/client/e.ts": "window.scrollTo(0, 0);",
    };
    expect(pureModulesUsingBrowserGlobals(files).map((violation) => violation.detail)).toEqual([
      "src/client/_a.ts uses document, location, self",
      "src/client/_b.ts uses Image, innerWidth",
    ]);
  });

  it("flags a top-level _ module in a feature's client folder too, but not a file in its dom/ folder", () => {
    const files = {
      "src/features/x/client/_a.ts": "export const back = () => history.back();",
      "src/features/x/client/dom/_b.ts": "document.title = text;",
      "src/features/x/client/page.ts": "window.scrollTo(0, 0);",
    };
    expect(pureModulesUsingBrowserGlobals(files).map((violation) => violation.detail)).toEqual(["src/features/x/client/_a.ts uses history"]);
  });
});

describe("pure-module-untested", () => {
  it("flags a top-level _ module in src/client that no file in test/ imports, even when a page imports it", () => {
    const files = {
      "src/client/_a.ts": "",
      "src/client/_b.ts": "",
      "src/client/_c.ts": "",
      "src/client/page.ts": 'import { b } from "./_b";\nimport { c } from "./_c";',
      "src/client/dom/d.ts": "",
      "test/a.test.ts": 'import { a } from "../src/client/_a";',
      "test/regressions/c.test.ts": 'import { c } from "../../src/client/_c.ts";',
      "test/raw.test.ts": 'import page from "../src/client/_b.ts?raw";',
    };
    expect(pureModulesWithoutTest(files).map((violation) => violation.detail)).toEqual(["src/client/_b.ts isn't imported by any file in test/"]);
  });

  it("flags an untested top-level _ module in a feature's client folder too", () => {
    const files = {
      "src/features/x/client/_a.ts": "",
      "src/features/x/client/_b.ts": "",
      "src/features/x/client/page.ts": 'import { b } from "./_b";',
      "src/features/x/client/dom/_c.ts": "",
      "test/a.test.ts": 'import { a } from "../src/features/x/client/_a";',
    };
    expect(pureModulesWithoutTest(files).map((violation) => violation.detail)).toEqual(["src/features/x/client/_b.ts isn't imported by any file in test/"]);
  });
});

describe("feature-client-imports-feature-client", () => {
  it("flags a feature's browser code that imports another feature's, but not its own or src/client's", () => {
    const files = {
      "src/features/gallery/client/gallery.ts": [
        'import { setUpRows } from "../../guestbook/client/dom/guestbook-row";',
        'import { whileBusy } from "../../../client/dom/busy";',
        'import { tile } from "./dom/tile";',
      ].join("\n"),
      "src/features/gallery/client/dom/tile.ts": 'import { setUpRecorder } from "../../../guestbook/client/dom/guestbook-recorder";',
      "src/features/guestbook/client/dom/guestbook-row.ts": "",
      "src/features/guestbook/client/dom/guestbook-recorder.ts": 'import { formatSeconds } from "./guestbook-row";',
      "src/client/dom/busy.ts": "",
      "test/gallery.test.ts": 'import { tile } from "../src/features/gallery/client/dom/tile";',
    };
    expect(featureClientsImportingFeatureClients(files)).toEqual([
      {
        rule: "feature-client-imports-feature-client",
        file: "src/features/gallery/client/gallery.ts",
        detail: "src/features/gallery/client/gallery.ts imports src/features/guestbook/client/dom/guestbook-row.ts",
      },
      {
        rule: "feature-client-imports-feature-client",
        file: "src/features/gallery/client/dom/tile.ts",
        detail: "src/features/gallery/client/dom/tile.ts imports src/features/guestbook/client/dom/guestbook-recorder.ts",
      },
    ]);
  });
});

describe("a broken rule", () => {
  it("fails, naming the file, the rule and the fix", () => {
    const violations: Violation[] = [
      { rule: "import-cycle", file: "src/a.ts", detail: "src/a.ts is in an import cycle: src/a.ts -> src/b.ts -> src/a.ts" },
      { rule: "storage-outside-queries", file: "src/b.ts", detail: "src/b.ts uses env.DB outside a queries.ts" },
    ];
    expect(ruleProblems(violations)).toEqual([
      `src/a.ts is in an import cycle: src/a.ts -> src/b.ts -> src/a.ts. Break the cycle: move what both sides need into a file that imports neither, such as one in src/core/. See "import-cycle" in docs/architecture.md.`,
      `src/b.ts uses env.DB outside a queries.ts. Move the D1 and R2 calls into the feature's queries.ts. See "storage-outside-queries" in docs/architecture.md.`,
    ]);
  });
});
