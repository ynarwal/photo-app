import { defineConfig, devices } from "@playwright/test";
import { ASSISTANT_FLAGS, ASSISTANT_SERVER, ASSISTANT_URL, BASE_URL, HTTPS_SERVER, SAFARI_SERVER, DIRECT_SERVER, STORAGE_ENTRY, STORAGE_FLAGS, STORAGE_SERVER, serverCommand, serverUrl } from "./e2e/worker";

// Servers are numbered from 0, so raising this means moving ASSISTANT_SERVER, HTTPS_SERVER and STORAGE_SERVER past the last one.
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
  webServer: [
    ...Array.from({ length: WORKERS }, (_, index) => ({
      command: serverCommand(index),
      url: `${serverUrl(index)}/health`,
      timeout: START_TIMEOUT_MS,
    })),
    { command: serverCommand(ASSISTANT_SERVER, ASSISTANT_FLAGS), url: `${ASSISTANT_URL}/health`, timeout: START_TIMEOUT_MS },
    { command: serverCommand(HTTPS_SERVER), url: `${SAFARI_SERVER.url}/health`, timeout: START_TIMEOUT_MS, ignoreHTTPSErrors: true },
    { command: serverCommand(STORAGE_SERVER, STORAGE_FLAGS, STORAGE_ENTRY), url: `${DIRECT_SERVER.url}/health`, timeout: START_TIMEOUT_MS, ignoreHTTPSErrors: true },
  ],
});
