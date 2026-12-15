import { defineConfig, mergeConfig } from "vitest/config";
import baseConfig from "./vitest.config";

// Stryker rewrites src in place with slower instrumented code, so tests that read the source text or time it can't run during mutation runs.
export default defineConfig(async (configEnv) =>
  mergeConfig(await baseConfig(configEnv), {
    test: { exclude: ["test/path-pattern.test.ts", "test/file-length.test.ts", "test/open-event.test.ts", "test/crc32-speed.test.ts", "node_modules/**"] },
  }),
);
