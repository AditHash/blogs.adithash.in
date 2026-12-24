import { defineConfig, devices } from "@playwright/test";

// The real site and API, with an empty test database. Only GitHub itself is imitated.
const SITE = "http://localhost:3100";
const API = "http://127.0.0.1:8100";
const REVALIDATE_SECRET = "only-for-local-browser-tests-0123456789";

export default defineConfig({
  testDir: "e2e",
  // Every test shares one database and one set of cached pages.
  workers: 1,
  timeout: 60_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"]],
  use: { baseURL: SITE, trace: "retain-on-failure", ...devices["Desktop Chrome"], contextOptions: { reducedMotion: "reduce" } },
  projects: [
    { name: "sign-in", testMatch: "sign-in.setup.js" },
    { name: "tests", testMatch: "*.spec.js", dependencies: ["sign-in"] },
  ],
  webServer: [
    {
      // Keeps idle connections longer than the site does, so it never closes one that is about to be reused.
      command: "uv run uvicorn tests.e2e_app:app --port 8100 --timeout-keep-alive 30",
      cwd: "../backend",
      url: `${API}/api/v1/health`,
      timeout: 60_000,
      reuseExistingServer: false,
    },
    {
      command: "npm run build && npx next start -p 3100",
      url: SITE,
      timeout: 180_000,
      env: { BACKEND_URL: API, REVALIDATE_SECRET },
      reuseExistingServer: false,
    },
  ],
});
