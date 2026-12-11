import { defineConfig, devices } from "@playwright/test";
import { BASE_URL, serverCommand, serverUrl } from "./e2e/worker";

const WORKERS = 3;

export default defineConfig({
  testDir: "e2e",
  workers: WORKERS,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: BASE_URL, trace: "retain-on-failure" },
  projects: [{ name: "phone", use: { ...devices["Pixel 7"] } }],
  webServer: Array.from({ length: WORKERS }, (_, index) => ({
    command: serverCommand(index),
    url: `${serverUrl(index)}/health`,
    timeout: 120_000,
  })),
});
