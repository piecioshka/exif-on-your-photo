// Modules to control application life and create native browser window
const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const exifr = require("exifr");
const {
  appLocations,
  bundlePath,
  formatBuild,
  readBuildInfo,
  trashFolderName,
  trashLayout,
  uninstallTargets,
} = require("./lib/app-info.js");
const { formatExposureTime } = require("./lib/photo-text.js");

const TOPBAR_HEIGHT = 40;
const TRAFFIC_LIGHT_SIZE = 12;
const TRAFFIC_LIGHT_X = 14;
const WINDOW_BACKGROUND = "#12161c";

// Test hook: end-to-end runs must never open a window on the developer's screen.
const HEADLESS = process.env.EXIF_ON_YOUR_PHOTO_HEADLESS === "1";
// Test hook: tests and screenshots keep their data away from the real install.
const ISOLATED_USER_DATA = process.env.EXIF_ON_YOUR_PHOTO_USER_DATA;

if (ISOLATED_USER_DATA) {
  app.setPath("userData", path.resolve(ISOLATED_USER_DATA));
}

const build = formatBuild(readBuildInfo(__dirname));

/** Files written by "photo:save"; only these may be shown in Finder. */
const savedPhotos = new Set();

let mainWindow = null;

function createWindow() {
  // Create the browser window.
  mainWindow = new BrowserWindow({
    show: !HEADLESS,
    // The toolbar carries two buttons, the save status and four settings.
    width: 1100,
    height: 700,
    minWidth: 400,
    minHeight: 400,
    backgroundColor: WINDOW_BACKGROUND,
    // The top bar of the page replaces the system title bar.
    titleBarStyle: "hidden",
    trafficLightPosition: {
      x: TRAFFIC_LIGHT_X,
      y: (TOPBAR_HEIGHT - TRAFFIC_LIGHT_SIZE) / 2,
    },
    // Windows and Linux have no traffic lights: the system buttons are drawn
    // over the right end of the top bar instead.
    ...(process.platform === "darwin"
      ? {}
      : {
          titleBarOverlay: {
            color: "#1a1f27",
            symbolColor: "#e6eaf0",
            height: TOPBAR_HEIGHT,
          },
        }),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      // Read once at startup so the renderer can show the version without
      // waiting on an async round trip.
      additionalArguments: [`--app-version=${app.getVersion()}`],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: !HEADLESS,
    },
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  // and load the index.html of the app.
  mainWindow.loadFile(path.join(__dirname, "index.html"));

  // Open the DevTools.
  //   mainWindow.webContents.openDevTools();
}

function appInfo() {
  return {
    version: app.getVersion(),
    build,
    canUninstall: app.isPackaged && bundlePath(app.getPath("exe")) !== null,
  };
}

/** Folders and files of the app that exist on this computer, for the settings view. */
function locations() {
  return appLocations({
    home: os.homedir(),
    // A development run uses Electron's own bundle, which is not the app's.
    bundle: app.isPackaged ? bundlePath(app.getPath("exe")) : null,
    dataDir: app.getPath("userData"),
    isolated: Boolean(ISOLATED_USER_DATA),
    exists: existsSync,
  });
}

/** Shows one of the app's locations in Finder; any other path is refused. */
function revealLocation(target) {
  if (!locations().some((location) => location.path === target)) {
    throw new TypeError("unknown location");
  }
  shell.showItemInFolder(target);
  return true;
}

/**
 * Gathers the targets in one dated folder and moves that folder to the Trash,
 * so the Trash shows a single item. A target on another volume cannot be
 * renamed into the folder and goes to the Trash on its own.
 */
async function trashTogether(targets) {
  const staging = await fs.mkdtemp(
    path.join(app.getPath("temp"), "exif-on-your-photo-uninstall-"),
  );
  const folder = path.join(staging, trashFolderName(new Date()));
  for (const { source, destination } of trashLayout(
    targets,
    os.homedir(),
    folder,
  )) {
    try {
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.rename(source, destination);
    } catch {
      await shell.trashItem(source);
    }
  }
  if (existsSync(folder)) {
    await shell.trashItem(folder);
  }
  await fs.rm(staging, { recursive: true, force: true });
}

/**
 * Moves the app with everything it left on disk to the Trash, then quits.
 * Chromium writes into the data folder once more while quitting, so a
 * detached shell removes what reappears there after the app exits.
 */
async function uninstall() {
  const bundle = bundlePath(app.getPath("exe"));
  if (!app.isPackaged || !bundle) {
    throw new Error("Only the packaged app can uninstall itself");
  }
  const { response } = await dialog.showMessageBox(mainWindow, {
    type: "warning",
    message: "Uninstall EXIF on your photo?",
    detail:
      "The app, its settings and caches move to the Trash, in one dated folder. Your photos and the WITH_EXIF folders stay where they are.",
    buttons: ["Uninstall", "Cancel"],
    defaultId: 1,
    cancelId: 1,
  });
  if (response !== 0) {
    return false;
  }
  const dataDir = app.getPath("userData");
  const targets = uninstallTargets({
    home: os.homedir(),
    bundle,
    dataDir,
    isolated: Boolean(ISOLATED_USER_DATA),
  });
  await trashTogether(targets.filter((target) => existsSync(target)));
  const cleanup = spawn(
    "/bin/sh",
    [
      "-c",
      'while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; rm -rf "$2"',
      "sh",
      String(process.pid),
      dataDir,
    ],
    { detached: true, stdio: "ignore" },
  );
  cleanup.unref();
  app.quit();
  return true;
}

ipcMain.handle("exif:read", async (_event, filePath) => {
  const tags = await exifr.parse(filePath);
  if (!tags) {
    return null;
  }
  return {
    focalLength: tags.FocalLength ?? null,
    fNumber: tags.FNumber ?? null,
    exposureTime: formatExposureTime(tags.ExposureTime),
    iso: tags.ISO ?? null,
  };
});

ipcMain.handle("photo:save", async (_event, { filePath, fileName, data }) => {
  const directory = path.join(path.dirname(filePath), "WITH_EXIF");
  await fs.mkdir(directory, { recursive: true });
  // The name comes from the renderer, so it stays a name: a path in there
  // would land the file outside WITH_EXIF.
  const target = path.join(directory, path.basename(fileName));
  await fs.writeFile(target, Buffer.from(data));
  savedPhotos.add(target);
  return target;
});

// The renderer may only point Finder at a file this run has saved.
ipcMain.handle("photo:reveal", (_event, target) => {
  if (!savedPhotos.has(target)) {
    throw new TypeError("unknown photo");
  }
  shell.showItemInFolder(target);
});

ipcMain.handle("app:info", () => appInfo());
ipcMain.handle("app:locations", () => locations());
ipcMain.handle("app:reveal-location", (_event, target) =>
  revealLocation(target),
);
ipcMain.handle("app:uninstall", () => uninstall());

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  if (HEADLESS) {
    app.dock?.hide();
  }
  createWindow();

  app.on("activate", function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on("window-all-closed", function () {
  if (process.platform !== "darwin") app.quit();
});
