// Smoke tests: open every page as a signed-in user and a visitor, on a computer and a phone,
// against the built app and local Supabase. Fails on an error message, a crash or a console
// error. Run: npm run build, then npm run test:smoke (needs `supabase start` and the env files).
import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

for (const file of [".env.local", ".env.test.local"]) if (existsSync(file)) process.loadEnvFile(file);

const PORT = 3200;

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "computer", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
