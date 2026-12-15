import { inspectRoutes } from "hono/dev";
import { describe, expect, it } from "vitest";
import { app, pathPattern } from "../src/index";

const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx,js}", { query: "?raw", import: "default", eager: true });
const source = Object.values(SOURCE_FILES).join("\n");

const ROUNDS = 25;
// Set this to the seed from a failure message to replay it.
const REPLAY_SEED: number | undefined = undefined;
const ORIGIN = "https://example.com";

// Backslash is left out because URL parsing turns it into a slash.
const CODE_POINT_RANGES: [number, number][] = [
  [0x20, 0x2e],
  [0x30, 0x5b],
  [0x5d, 0x7e],
  [0xa1, 0xff],
  [0x391, 0x3c9],
  [0x4e00, 0x4fff],
  [0x1f600, 0x1f64f],
];

type Random = () => number;
type Generated = { text: string; secrets: string[] };
type Leak = { seed: number; path: string; logged: string; secret: string };

const SOURCE_PATTERNS = [...source.matchAll(/(\w+_PATH_PATTERN)\s*=\s*\/([^\n]+)\/[a-z]*;/g)].map((match) => ({
  name: match[1]!,
  source: match[2]!,
}));

function honoSegmentSource(segment: string): string {
  const param = /^:\w+(?:\{(.+)\})?$/.exec(segment);
  if (param) return `(${param[1] ?? "[^/]+"})`;
  return segment.replace(/[.\\]/g, "\\$&");
}

function honoPathSource(path: string): string {
  const segments = path.split("/").slice(1).map(honoSegmentSource);
  return `^\\/${segments.join("\\/")}$`;
}

const ROUTE_PATTERNS = inspectRoutes(app)
  .filter((route) => !route.isMiddleware && !route.path.includes("*"))
  .map((route) => ({ name: `${route.method} ${route.path}`, source: honoPathSource(route.path) }));

const PATTERNS = [...SOURCE_PATTERNS, ...ROUTE_PATTERNS];

function seededRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function integer(random: Random, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

function hex(random: Random, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += integer(random, 0, 15).toString(16);
  return out;
}

function unicode(random: Random): string {
  let out = "";
  const length = integer(random, 8, 16);
  for (let i = 0; i < length; i++) {
    const [low, high] = CODE_POINT_RANGES[integer(random, 0, CODE_POINT_RANGES.length - 1)]!;
    out += String.fromCodePoint(integer(random, low, high));
  }
  return out;
}

function uuid(random: Random): string {
  return `${hex(random, 8)}-${hex(random, 4)}-${hex(random, 4)}-${hex(random, 4)}-${hex(random, 12)}`;
}

// Every value a route captures must be listed here, so a new kind of value gets a decision.
function valueFor(atom: string, random: Random): Generated {
  if (atom === "[^/]+") return secret(unicode(random));
  if (atom === ".*") return secret(unicode(random));
  const isNumber = atom === "\\d+" || atom === "[0-9]+";
  if (isNumber) return secret(String(integer(random, 0, 1_000_000_000)));
  if (atom === "[0-9a-f-]{36}") return secret(uuid(random));
  if (atom === "[0-9a-f]{32}") return secret(hex(random, 32));
  // Asset file names and content hashes are public: every page links to them.
  if (atom === "[0-9a-f]+") return { text: hex(random, integer(random, 1, 16)), secrets: [] };
  if (atom === "[a-z-]+") return { text: "guest-script", secrets: [] };
  throw new Error(`No generator for "${atom}". Say in path-pattern.test.ts whether it is secret.`);
}

function secret(text: string): Generated {
  return { text, secrets: [text] };
}

function generatePath(pattern: string, random: Random): Generated {
  let i = 0;

  function sequence(): Generated {
    const parts: Generated[] = [];
    while (i < pattern.length && pattern[i] !== ")" && pattern[i] !== "|") parts.push(element());
    return { text: parts.map((part) => part.text).join(""), secrets: parts.flatMap((part) => part.secrets) };
  }

  function group(): Generated {
    i += pattern.startsWith("?:", i) ? 2 : 0;
    const options = [sequence()];
    while (pattern[i] === "|") {
      i++;
      options.push(sequence());
    }
    i++;
    const chosen = options[integer(random, 0, options.length - 1)]!;
    const isOptional = pattern[i] === "?";
    if (!isOptional) return chosen;
    i++;
    return random() < 0.5 ? { text: "", secrets: [] } : chosen;
  }

  function quantified(start: number): Generated {
    const quantifier = /^(\+|\*|\{\d+\})/.exec(pattern.slice(i))![0];
    i += quantifier.length;
    return valueFor(pattern.slice(start, i), random);
  }

  function element(): Generated {
    const start = i;
    const char = pattern[i]!;
    i++;
    if (char === "^" || char === "$") return { text: "", secrets: [] };
    if (char === "(") return group();
    if (char === ".") return quantified(start);
    if (char === "[") {
      i = pattern.indexOf("]", i) + 1;
      return quantified(start);
    }
    if (char === "\\" && pattern[i] === "d") {
      i++;
      return quantified(start);
    }
    if (char === "\\") {
      i++;
      return { text: pattern[i - 1]!, secrets: [] };
    }
    return { text: char, secrets: [] };
  }

  return sequence();
}

function asRequestPath(path: string): string {
  const url = new URL(ORIGIN);
  url.pathname = path;
  return url.pathname;
}

function findLeak(redact: (path: string) => string, seed: number): Leak | undefined {
  const random = seededRandom(seed);
  for (let round = 0; round < ROUNDS; round++) {
    for (const pattern of PATTERNS) {
      const { text: path, secrets } = generatePath(pattern.source, random);
      if (!new RegExp(pattern.source).test(path)) throw new Error(`Generated ${path} does not match ${pattern.name}`);
      for (const candidate of [path, asRequestPath(path)]) {
        const logged = redact(candidate);
        const leaked = secrets.find((value) => logged.includes(value) || logged.includes(asRequestPath(`/${value}`).slice(1)));
        if (leaked !== undefined) return { seed, path: candidate, logged, secret: leaked };
      }
    }
  }
  return undefined;
}

describe("pathPattern", () => {
  it("finds the route patterns in src", () => {
    const names = PATTERNS.map((pattern) => pattern.name);
    expect(names).toContain("EVENT_ANY_PATH_PATTERN");
    expect(names).toContain("POST /host/events/:id{[0-9]+}/review/:target{all|[0-9a-f-]{36}}/:action{approve|delete}");
    expect(PATTERNS.length * ROUNDS).toBeGreaterThanOrEqual(1000);
  });

  it("also builds cases from the routes Hono serves, so a route that leaves legacyFetch stays covered", () => {
    expect(honoPathSource("/e/:token{[0-9a-f]{32}}/photos.zip")).toBe("^\\/e\\/([0-9a-f]{32})\\/photos\\.zip$");
    expect(honoPathSource("/host/events/:id")).toBe("^\\/host\\/events\\/([^/]+)$");
    expect(PATTERNS.map((pattern) => pattern.name)).toContain("GET /e/:token{[0-9a-f]{32}}/guestbook");
  });

  it("never logs a share token, id or guest-typed segment", () => {
    const seed = REPLAY_SEED ?? Math.floor(Math.random() * 2 ** 32);
    const leak = findLeak(pathPattern, seed);
    const message = leak && `seed ${leak.seed}: ${leak.path} was logged as ${leak.logged}, leaking ${leak.secret}`;
    expect(message).toBeUndefined();
  });

  it("catches a redactor that logs the path unchanged", () => {
    expect(findLeak((path) => path, 1)).toBeDefined();
  });
});
