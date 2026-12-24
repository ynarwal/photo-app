import { defineConfig, devices } from "@playwright/test";
import { BASE_URL, SERVERS_READY_PORT } from "./e2e/worker";

// Raising this means a server for each worker in e2e/worker.ts, before ASSISTANT_SERVER, HTTPS_SERVER and STORAGE_SERVER.
const WORKERS = 1;
const START_TIMEOUT_MS = 120_000;

export default defineConfig({
  testDir: "e2e",
  workers: WORKERS,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? "github" : "list",
  // Specs that check motion opt back in with test.use({ reducedMotion: "no-preference" }).
  use: { baseURL: BASE_URL, trace: "retain-on-failure", reducedMotion: "reduce" },
  projects: [{ name: "phone", use: { ...devices["Pixel 7"] } }],
  webServer: { command: "node e2e/start-servers.ts", url: `http://localhost:${SERVERS_READY_PORT}`, timeout: START_TIMEOUT_MS },
});
