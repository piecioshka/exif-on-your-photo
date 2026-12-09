// Regenerates the README screenshots without showing a window. Everything in
// them is made up: sample photos drawn on a canvas, invented EXIF values and
// example paths, with the app's data in a scratch folder under tmp/.
//
// Run with: npm run screenshots
const { mkdirSync, writeFileSync } = require("node:fs");
const path = require("node:path");

const { ROOT, launch } = require("../e2e/helpers.js");

const PHOTOS_DIR = path.join(ROOT, "tmp", "screenshots", "photos");
const OUTPUT_DIR = path.join(ROOT, "docs", "screenshots");
const WIDTH = 900;

const PHOTOS = [
  {
    name: "dusk.jpg",
    width: 1920,
    height: 1280,
    colors: ["#1d2b53", "#f08a5d", "#ffd56b", "#3a2b47", "#231a33", "#120d1c"],
    exif: { focalLength: 35, fNumber: 1.8, exposureTime: "1/250", iso: 200 },
  },
  {
    name: "hills.jpg",
    width: 1920,
    height: 1280,
    colors: ["#5aa9e6", "#cdeaf7", "#ffffff", "#6a994e", "#386641", "#1f3d27"],
    exif: { focalLength: 24, fNumber: 4, exposureTime: "1/500", iso: 100 },
  },
  {
    name: "dunes.jpg",
    width: 1280,
    height: 1920,
    colors: ["#f4a261", "#fde2c0", "#fff3d6", "#e09f5a", "#bc6c25", "#7f4f24"],
    exif: { focalLength: 85, fNumber: 2.8, exposureTime: "1/160", iso: 100 },
  },
];

const LOCATIONS = [
  "/Applications/EXIF on your photo.app",
  "~/Library/Application Support/EXIF on your photo",
  "~/Library/Preferences/pl.piecioshka.exif-on-your-photo.plist",
].map((display) => ({ path: display, display }));

/**
 * Draws the sample photos in the app's own page: a sky, a sun and three
 * ridges. No real photo ever gets near a screenshot.
 */
async function drawPhotos(page) {
  mkdirSync(PHOTOS_DIR, { recursive: true });
  for (const photo of PHOTOS) {
    const base64 = await page.evaluate(({ width, height, colors }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      const [skyTop, skyBottom, sun, ...ridges] = colors;
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, skyTop);
      sky.addColorStop(0.7, skyBottom);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = sun;
      ctx.beginPath();
      ctx.arc(width * 0.68, height * 0.42, width * 0.07, 0, Math.PI * 2);
      ctx.fill();
      ridges.forEach((color, index) => {
        const base = height * (0.55 + index * 0.13);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, height);
        for (let x = 0; x <= width; x += 8) {
          const wave =
            Math.sin((x / width) * Math.PI * (2 + index) + index * 1.7) *
            height *
            0.05;
          ctx.lineTo(x, base + wave);
        }
        ctx.lineTo(width, height);
        ctx.fill();
      });
      return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
    }, photo);
    writeFileSync(
      path.join(PHOTOS_DIR, photo.name),
      Buffer.from(base64, "base64"),
    );
  }
}

/** Replaces the handlers that would read real files or list real paths. */
function stubHandlers(app) {
  return app.evaluate(
    ({ app: electronApp, ipcMain }, { photos, locations }) => {
      ipcMain.removeHandler("exif:read");
      ipcMain.handle("exif:read", (_event, filePath) => {
        const photo = photos.find((item) => filePath.endsWith(item.name));
        return photo ? photo.exif : null;
      });
      ipcMain.removeHandler("app:locations");
      ipcMain.handle("app:locations", () => locations);
      ipcMain.removeHandler("app:info");
      ipcMain.handle("app:info", () => ({
        version: electronApp.getVersion(),
        build: "0bd0b23 (2026-11-12 16:31)",
        canUninstall: true,
      }));
    },
    { photos: PHOTOS, locations: LOCATIONS },
  );
}

function resize(app, height) {
  return app.evaluate(
    ({ BrowserWindow }, [width, contentHeight]) => {
      BrowserWindow.getAllWindows()[0].setContentSize(width, contentHeight);
    },
    [WIDTH, height],
  );
}

async function shoot(app, page, name, height) {
  await resize(app, height);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUTPUT_DIR, name) });
  console.log(`Saved docs/screenshots/${name}`);
}

async function main() {
  const { app, page } = await launch();
  try {
    await stubHandlers(app);
    await page.reload();
    await drawPhotos(page);

    await shoot(app, page, "preview-empty.png", 392);

    await page
      .locator("#input-label")
      .setInputFiles(PHOTOS.map((photo) => path.join(PHOTOS_DIR, photo.name)));
    await page
      .locator(".thumb")
      .nth(PHOTOS.length - 1)
      .waitFor();
    await shoot(app, page, "preview.png", 392);

    await page.getByRole("link", { name: "Settings" }).click();
    await page
      .locator(".locations__row")
      .nth(LOCATIONS.length - 1)
      .waitFor();
    await shoot(app, page, "settings.png", 640);
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
