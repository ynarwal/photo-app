import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { buildClient } from "./scripts/build-client.ts";

// Made up for the tests. The real key is a Worker secret.
const TEST_PUSH_KEY = '{"x":"S2yfZhp8sU8YpdX_gv-GXxfRd-wkUj7---tZiEPmxS4","y":"9Legx0csV1iq19Nc5owq2FZ04f2xLIvkUKMEC8nujXg","d":"uwOdcwKAIbeAN_p3dOHba-Zwu9UWLzkrEWBuPwOZfGw"}';

export async function testConfig() {
  const migrations = await readD1Migrations("./migrations");
  return {
    plugins: [
      cloudflareTest({
        remoteBindings: false,
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: { bindings: { TEST_MIGRATIONS: migrations, RESEND_API_KEY: "test-key", STRIPE_SECRET_KEY: "sk_test_stub", STRIPE_WEBHOOK_SECRET: "whsec_test_stub", VAPID_PRIVATE_KEY: TEST_PUSH_KEY } },
      }),
    ],
    // The package's main entry imports Node's file system, which the Workers runtime lacks. This is the same code built for browsers.
    resolve: { alias: { mediabunny: `${import.meta.dirname}/node_modules/mediabunny/dist/bundles/mediabunny.mjs` } },
    test: {
      isolate: false,
      include: ["test/**/*.test.ts"],
      setupFiles: ["./test/apply-migrations.ts"],
      // Read by scripts/untested-changes.ts when `npm test` passes --coverage.
      coverage: { provider: "istanbul" as const, include: ["src/**/*.ts", "src/**/*.tsx"], reporter: ["json" as const], reportsDirectory: "coverage" },
    },
  };
}

export default defineConfig(async () => {
  await buildClient();
  return testConfig();
});
