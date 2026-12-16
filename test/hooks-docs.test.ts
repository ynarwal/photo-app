import { describe, expect, it } from "vitest";

const FEATURE_SOURCE = Object.values(import.meta.glob<string>("../src/core/feature.ts", { query: "?raw", import: "default", eager: true }))[0]!;
const ARCHITECTURE = Object.values(import.meta.glob<string>("../docs/architecture.md", { query: "?raw", import: "default", eager: true }))[0]!;

const NOT_HOOKS = ["name"];
const TYPE_NAMES = ["Feature", "HostEventPageParts", "HostEventPageSpots", "EventPageParts", "EventPageSpots", "Announcements"];

function fieldsOf(source: string, typeName: string): string[] {
  const lines = source.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`export type ${typeName} = `));
  if (start === -1) return [];
  const end = lines.findIndex((line, index) => index > start && line.startsWith("};"));
  const fields = lines.slice(start + 1, end).flatMap((line) => /^ {2}(\w+)\??:/.exec(line)?.[1] ?? []);
  return typeName === "Feature" ? [...routeFields(source), ...fields] : fields;
}

function routeFields(source: string): string[] {
  const line = source.split("\n").find((text) => text.startsWith("type FeatureRoutes = "))!;
  return [...new Set([...line.matchAll(/(\w+)\??:/g)].map((match) => match[1]!))];
}

function hooksInSource(source: string): string[] {
  return TYPE_NAMES.flatMap((typeName) => fieldsOf(source, typeName).filter((field) => !NOT_HOOKS.includes(field)).map((field) => `${typeName}.${field}`));
}

function hooksInDocs(doc: string): string[] {
  const section = doc.split("\n## ").find((part) => part.startsWith("Hooks\n")) ?? "";
  let typeName = "";
  return section.split("\n").flatMap((line) => {
    const heading = /^### (\w+)/.exec(line);
    if (heading) typeName = heading[1]!;
    const entry = /^- `(\w+)`:/.exec(line);
    return entry ? [`${typeName}.${entry[1]}`] : [];
  });
}

function hookProblems(source: string, doc: string): string[] {
  const inSource = hooksInSource(source);
  const inDocs = hooksInDocs(doc);
  const missing = inSource.filter((hook) => !inDocs.includes(hook)).map((hook) => `${hook} has no line in the Hooks section of docs/architecture.md`);
  const stale = inDocs.filter((hook) => !inSource.includes(hook)).map((hook) => `The Hooks section of docs/architecture.md names ${hook}, which is not a hook`);
  return [...missing, ...stale];
}

const FIXTURE_SOURCE = [
  "export type Announcements = {",
  "  guestContributed: { eventId: number };",
  "};",
  "export type EventPageParts = {",
  "  section?: (event: OpenEvent) => Child;",
  "};",
  "export type HostEventPageParts = {",
  "  css?: string;",
  "};",
  "type FeatureRoutes = { basePath: string; routes: Hono<AppEnv> } | { basePath?: undefined; routes?: undefined };",
  "export type Feature = FeatureRoutes & {",
  "  name: string;",
  "  // a comment: with a colon",
  "  css?: string;",
  "};",
].join("\n");

const FIXTURE_DOC = [
  "# Architecture",
  "## Hooks",
  "### Feature",
  "- `basePath`: a.",
  "- `routes`: b.",
  "- `css`: c.",
  "### HostEventPageParts",
  "- `css`: d.",
  "### EventPageParts",
  "- `section`: e.",
  "### Announcements",
  "- `guestContributed`: f.",
  "## Rules",
].join("\n");

describe("docs/architecture.md hooks", () => {
  it("reads the hooks from feature.ts and the Hooks section", () => {
    expect(hooksInSource(FEATURE_SOURCE)).toContain("Feature.scheduled");
    expect(hooksInSource(FEATURE_SOURCE)).toContain("Feature.routes");
    expect(hooksInDocs(ARCHITECTURE).length).toBeGreaterThan(0);
  });

  it("finds every hook type in feature.ts", () => {
    for (const typeName of TYPE_NAMES) expect(FEATURE_SOURCE).toContain(`export type ${typeName} = `);
  });

  it("has a line for every hook and only for hooks that exist", () => {
    expect(hookProblems(FEATURE_SOURCE, ARCHITECTURE)).toEqual([]);
  });

  it("accepts a section that covers every hook", () => {
    expect(hookProblems(FIXTURE_SOURCE, FIXTURE_DOC)).toEqual([]);
  });

  it("names a hook that has no line", () => {
    const doc = FIXTURE_DOC.replace("- `section`: e.\n", "");
    expect(hookProblems(FIXTURE_SOURCE, doc)).toEqual(["EventPageParts.section has no line in the Hooks section of docs/architecture.md"]);
  });

  it("names a line for something that is not a hook", () => {
    const doc = FIXTURE_DOC.replace("- `section`: e.", "- `section`: e.\n- `gone`: g.");
    expect(hookProblems(FIXTURE_SOURCE, doc)).toEqual(["The Hooks section of docs/architecture.md names EventPageParts.gone, which is not a hook"]);
  });

  it("does not count name as a hook", () => {
    expect(hooksInSource(FIXTURE_SOURCE)).not.toContain("Feature.name");
  });

  it("fails when the doc has no Hooks section", () => {
    expect(hookProblems(FIXTURE_SOURCE, "## Rules")).toHaveLength(6);
  });
});
