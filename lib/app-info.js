// What the settings view shows about the app itself: the build, the places it
// leaves on disk and how the Uninstall action lays them out in the Trash.
// Pure functions (the file system comes in as arguments), unit tested in tests/.

const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const BUNDLE_ID = "pl.piecioshka.exif-on-your-photo";
const PRODUCT_NAME = "EXIF on your photo";
const BUILD_INFO_FILE = "build-info.json";

/**
 * The `.app` bundle that contains the executable, or null when the app does
 * not run from a bundle (Windows, Linux).
 *
 * @param {string} executable
 * @returns {string | null}
 */
function bundlePath(executable) {
  const marker = ".app/Contents/MacOS/";
  const index = executable.indexOf(marker);
  return index === -1 ? null : executable.slice(0, index + ".app".length);
}

/**
 * Commit and commit date of the build. The packaged app reads the file
 * written by scripts/build-info.js, a development run asks git.
 *
 * @param {string} rootDir directory holding build-info.json
 * @returns {{ commit: string, date: string | null } | null}
 */
function readBuildInfo(rootDir) {
  try {
    const info = JSON.parse(
      readFileSync(path.join(rootDir, BUILD_INFO_FILE), "utf8"),
    );
    if (info && typeof info.commit === "string") {
      return {
        commit: info.commit,
        date: typeof info.date === "string" ? info.date : null,
      };
    }
  } catch {
    // No build file, so this is a development run.
  }
  try {
    const [commit, date] = execFileSync(
      "git",
      ["log", "-1", "--format=%h%n%cI"],
      { cwd: rootDir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    )
      .trim()
      .split("\n");
    return commit ? { commit, date: date ?? null } : null;
  } catch {
    return null;
  }
}

const pad = (n) => String(n).padStart(2, "0");

/**
 * `0bd0b23 (2026-11-12 16:31)`, in local time; null without build info.
 *
 * @param {{ commit: string, date: string | null } | null} info
 * @returns {string | null}
 */
function formatBuild(info) {
  if (!info) {
    return null;
  }
  const date = info.date ? new Date(info.date) : null;
  if (!date || Number.isNaN(date.getTime())) {
    return info.commit;
  }
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${info.commit} (${day} ${pad(date.getHours())}:${pad(date.getMinutes())})`;
}

/**
 * Everything the app leaves on disk, for the Uninstall action. The app has
 * no library of its own, so the data folder only holds what Chromium keeps
 * there. With a data folder moved elsewhere (tests, screenshots) the system
 * locations belong to the real install and stay.
 *
 * @param {{ home: string, bundle: string | null, dataDir: string, isolated: boolean }} options
 * @returns {Array<string | null>}
 */
function uninstallTargets({ home, bundle, dataDir, isolated }) {
  const targets = [bundle, dataDir];
  if (isolated) {
    return targets;
  }
  const library = path.join(home, "Library");
  return [
    ...targets,
    path.join(library, "Preferences", `${BUNDLE_ID}.plist`),
    path.join(library, "Caches", BUNDLE_ID),
    path.join(library, "HTTPStorages", BUNDLE_ID),
    path.join(library, "Saved Application State", `${BUNDLE_ID}.savedState`),
    path.join(library, "Logs", PRODUCT_NAME),
  ];
}

/**
 * A path for people to read: inside the home folder it starts with `~`.
 *
 * @param {string} target
 * @param {string} home
 * @returns {string}
 */
function displayPath(target, home) {
  if (target === home) {
    return "~";
  }
  return target.startsWith(`${home}/`)
    ? `~${target.slice(home.length)}`
    : target;
}

/**
 * The places on disk that hold files of the app right now: the same list the
 * Uninstall action moves to the Trash, without the ones that do not exist.
 *
 * @param {{ home: string, bundle: string | null, dataDir: string, isolated: boolean, exists: (target: string) => boolean }} options
 * @returns {Array<{ path: string, display: string }>}
 */
function appLocations({ home, bundle, dataDir, isolated, exists }) {
  return uninstallTargets({ home, bundle, dataDir, isolated })
    .filter((target) => target !== null && exists(target))
    .map((target) => ({ path: target, display: displayPath(target, home) }));
}

/**
 * The single dated folder the Uninstall action leaves in the Trash, e.g.
 * `EXIF on your photo 2026-11-12`.
 *
 * @param {Date} date
 * @returns {string}
 */
function trashFolderName(date) {
  return `${PRODUCT_NAME} ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Where each target goes inside the trash folder. Paths keep their place
 * relative to the home folder (or to the disk root outside it), so
 * `Application Support/<name>` and `Logs/<name>` do not collide.
 *
 * @param {string[]} targets
 * @param {string} home
 * @param {string} folder
 * @returns {Array<{ source: string, destination: string }>}
 */
function trashLayout(targets, home, folder) {
  return targets.map((source) => {
    const fromHome = path.relative(home, source);
    const relative =
      fromHome.startsWith("..") || path.isAbsolute(fromHome)
        ? path.relative("/", source)
        : fromHome;
    return { source, destination: path.join(folder, relative) };
  });
}

module.exports = {
  BUNDLE_ID,
  PRODUCT_NAME,
  BUILD_INFO_FILE,
  appLocations,
  bundlePath,
  displayPath,
  formatBuild,
  readBuildInfo,
  trashFolderName,
  trashLayout,
  uninstallTargets,
};
