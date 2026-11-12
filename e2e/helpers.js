const { mkdirSync, mkdtempSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const { _electron: electron } = require("@playwright/test");

const ROOT = path.resolve(__dirname, "..");
const TMP_ROOT = path.join(ROOT, "tmp", "e2e");

// A 1x1 PNG without EXIF: enough for the app to preview and save a photo.
const SAMPLE_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/** The environment for the app: headless, without the editor's Electron flag. */
function cleanEnv() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== "ELECTRON_RUN_AS_NODE") {
      env[key] = value;
    }
  }
  return { ...env, EXIF_ON_YOUR_PHOTO_HEADLESS: "1" };
}

/**
 * Launches the app from source without showing a window, with its data in a
 * scratch folder, and makes sure Finder can never be opened by a test.
 *
 * @returns {Promise<{ app: import("@playwright/test").ElectronApplication, page: import("@playwright/test").Page, dir: string }>}
 */
async function launch() {
  mkdirSync(TMP_ROOT, { recursive: true });
  const dir = mkdtempSync(path.join(TMP_ROOT, "run-"));
  const app = await electron.launch({
    args: [ROOT],
    cwd: ROOT,
    env: {
      ...cleanEnv(),
      EXIF_ON_YOUR_PHOTO_USER_DATA: path.join(dir, "user-data"),
    },
  });
  await app.evaluate(({ shell }) => {
    globalThis.revealedPaths = [];
    shell.showItemInFolder = (target) => {
      globalThis.revealedPaths.push(target);
    };
  });
  const page = await app.firstWindow();
  await page.waitForLoadState("domcontentloaded");
  return { app, page, dir };
}

/** Paths the app asked Finder to show since the launch. */
function revealedPaths(app) {
  return app.evaluate(() => globalThis.revealedPaths);
}

/**
 * @param {string} dir scratch folder of the run
 * @returns {string} path of a made-up photo
 */
function writeSamplePhoto(dir) {
  const directory = path.join(dir, "photos");
  mkdirSync(directory, { recursive: true });
  const file = path.join(directory, "sample.png");
  writeFileSync(file, Buffer.from(SAMPLE_PNG, "base64"));
  return file;
}

module.exports = { ROOT, launch, revealedPaths, writeSamplePhoto };
