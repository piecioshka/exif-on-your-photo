import { describe, expect, it } from "vitest";

import {
  appLocations,
  bundlePath,
  displayPath,
  formatBuild,
  trashFolderName,
  trashLayout,
  uninstallTargets,
} from "../lib/app-info.js";

const HOME = "/Users/sample";
const BUNDLE = "/Applications/EXIF on your photo.app";
const DATA_DIR = `${HOME}/Library/Application Support/EXIF on your photo`;

describe("bundlePath", () => {
  it("finds the bundle around the executable", () => {
    expect(bundlePath(`${BUNDLE}/Contents/MacOS/EXIF on your photo`)).toBe(
      BUNDLE,
    );
  });

  it("returns null outside a bundle", () => {
    expect(bundlePath("/usr/bin/exif-on-your-photo")).toBeNull();
  });
});

describe("formatBuild", () => {
  it("prints the commit with its date in local time", () => {
    const date = new Date(2026, 10, 12, 16, 31).toISOString();
    expect(formatBuild({ commit: "0bd0b23", date })).toBe(
      "0bd0b23 (2026-11-12 16:31)",
    );
  });

  it("falls back to the commit alone", () => {
    expect(formatBuild({ commit: "0bd0b23", date: null })).toBe("0bd0b23");
    expect(formatBuild({ commit: "0bd0b23", date: "nonsense" })).toBe(
      "0bd0b23",
    );
  });

  it("returns null without build info", () => {
    expect(formatBuild(null)).toBeNull();
  });
});

describe("displayPath", () => {
  it("shortens the home folder to a tilde", () => {
    expect(displayPath(DATA_DIR, HOME)).toBe(
      "~/Library/Application Support/EXIF on your photo",
    );
    expect(displayPath(HOME, HOME)).toBe("~");
  });

  it("leaves other paths alone", () => {
    expect(displayPath(BUNDLE, HOME)).toBe(BUNDLE);
    expect(displayPath("/Users/sample-other/file", HOME)).toBe(
      "/Users/sample-other/file",
    );
  });
});

describe("uninstallTargets", () => {
  it("lists the bundle, the data folder and the system locations", () => {
    const targets = uninstallTargets({
      home: HOME,
      bundle: BUNDLE,
      dataDir: DATA_DIR,
      isolated: false,
    });
    expect(targets).toEqual([
      BUNDLE,
      DATA_DIR,
      `${HOME}/Library/Preferences/pl.piecioshka.exif-on-your-photo.plist`,
      `${HOME}/Library/Caches/pl.piecioshka.exif-on-your-photo`,
      `${HOME}/Library/HTTPStorages/pl.piecioshka.exif-on-your-photo`,
      `${HOME}/Library/Saved Application State/pl.piecioshka.exif-on-your-photo.savedState`,
      `${HOME}/Library/Logs/EXIF on your photo`,
    ]);
  });

  it("never touches the system locations with an isolated data folder", () => {
    const targets = uninstallTargets({
      home: HOME,
      bundle: null,
      dataDir: "/work/tmp/user-data",
      isolated: true,
    });
    expect(targets).toEqual([null, "/work/tmp/user-data"]);
  });
});

describe("appLocations", () => {
  it("hides the places that do not exist", () => {
    const locations = appLocations({
      home: HOME,
      bundle: null,
      dataDir: DATA_DIR,
      isolated: false,
      exists: (target) => target === DATA_DIR,
    });
    expect(locations).toEqual([
      {
        path: DATA_DIR,
        display: "~/Library/Application Support/EXIF on your photo",
      },
    ]);
  });
});

describe("trashFolderName", () => {
  it("carries the ISO date", () => {
    expect(trashFolderName(new Date(2026, 0, 5))).toBe(
      "EXIF on your photo 2026-01-05",
    );
  });
});

describe("trashLayout", () => {
  it("keeps paths relative to the home folder or the disk root", () => {
    const folder = "/staging/EXIF on your photo 2026-11-12";
    expect(trashLayout([BUNDLE, DATA_DIR], HOME, folder)).toEqual([
      {
        source: BUNDLE,
        destination: `${folder}/Applications/EXIF on your photo.app`,
      },
      {
        source: DATA_DIR,
        destination: `${folder}/Library/Application Support/EXIF on your photo`,
      },
    ]);
  });
});
