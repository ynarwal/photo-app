import { existsSync, globSync, readFileSync } from "node:fs";
import { relative } from "node:path";
import { defineConfig, mergeConfig } from "vitest/config";
import { testConfig } from "./vitest.config.ts";

const RAW_IMPORT = /\?raw$/;

// Stryker rewrites src in place and keeps the originals in a backup folder. Tests that read source text get the original.
const ORIGINAL_SOURCE_TEXT = {
  name: "original-source-text",
  enforce: "pre" as const,
  load(id: string): string | null {
    if (!RAW_IMPORT.test(id)) return null;
    const path = relative(import.meta.dirname, id.replace(RAW_IMPORT, ""));
    const original = globSync(`${import.meta.dirname}/.stryker-tmp/backup-*/`).map((backup) => `${backup}/${path}`).find((file) => existsSync(file));
    return original ? `export default ${JSON.stringify(readFileSync(original, "utf8"))}` : null;
  },
};

// Instrumented code is slower, so tests that time it can't run during mutation runs.
// The browser scripts are built by `npm run mutate` before Stryker rewrites their source.
export default defineConfig(async () =>
  mergeConfig(await testConfig(), {
    plugins: [ORIGINAL_SOURCE_TEXT],
    test: { setupFiles: ["./test/stryker-fresh-coverage.ts"], exclude:["test/path-pattern.test.ts", "test/crc32-speed.test.ts", "node_modules/**"] },
  }),
);
