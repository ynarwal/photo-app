import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { buildClient } from "./scripts/build-client.ts";

export async function testConfig() {
  const migrations = await readD1Migrations("./migrations");
  return {
    plugins: [
      cloudflareTest({
        remoteBindings: false,
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: { bindings: { TEST_MIGRATIONS: migrations, RESEND_API_KEY: "test-key", STRIPE_SECRET_KEY: "sk_test_stub", STRIPE_WEBHOOK_SECRET: "whsec_test_stub" } },
      }),
    ],
    test: { isolate: false, include: ["test/**/*.test.ts"], setupFiles: ["./test/apply-migrations.ts"] },
  };
}

export default defineConfig(async () => {
  await buildClient();
  return testConfig();
});
