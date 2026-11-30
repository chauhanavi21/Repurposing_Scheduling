import { defineConfig } from "@playwright/test";

const url = "http://127.0.0.1:3186";

export default defineConfig({
  testDir: "./e2e",
  use: {
    baseURL: url,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? {
          launchOptions: {
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
          },
        }
      : {}),
  },
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 3186",
    url,
    env: { ANTHROPIC_API_KEY: "" },
    reuseExistingServer: false,
  },
});
