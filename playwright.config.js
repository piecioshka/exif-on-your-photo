const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./e2e",
  outputDir: "./tmp/test-results",
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  // One Electron at a time: the runs are short and the machine may be busy.
  workers: 1,
  reporter: "list",
  timeout: 30_000,
});
