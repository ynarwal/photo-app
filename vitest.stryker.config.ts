import { defineConfig, mergeConfig } from "vitest/config";
import baseConfig from "./vitest.config";

// Stryker rewrites src in place, so tests that parse the source text can't read it during mutation runs.
export default defineConfig(async (configEnv) =>
  mergeConfig(await baseConfig(configEnv), { test: { exclude: ["test/path-pattern.test.ts", "node_modules/**"] } }),
);
