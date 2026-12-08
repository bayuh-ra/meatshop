import { defineConfig } from "@playwright/test";

// The e2e tests run against a server you start yourself:
//   pnpm dev:prod      (port 3100, uses the Neon dev database)
// No webServer is configured on purpose, so nothing here ever starts a server.
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  // One worker, no parallel files: the tests share one database and a per-IP rate limit.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3100",
    trace: "retain-on-failure",
  },
  // PW_CHANNEL=chrome uses the installed Google Chrome (fresh profile) instead of a downloaded Chromium.
  projects: [{ name: "chromium", use: { browserName: "chromium", ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}) } }],
});
