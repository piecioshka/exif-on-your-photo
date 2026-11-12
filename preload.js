// The renderer runs sandboxed, so every Node.js API it needs has to be
// exposed here explicitly. A sandboxed preload may only require "electron",
// "events", "timers" and "url" - anything else kills the whole script.

const { contextBridge, ipcRenderer, webUtils } = require("electron");

// The main process passes the version in as a switch, so it is available
// synchronously - no flash of an empty label while an IPC call resolves.
const versionArgument = process.argv.find((argument) =>
  argument.startsWith("--app-version="),
);

contextBridge.exposeInMainWorld("photoApi", {
  version: versionArgument ? versionArgument.split("=")[1] : "",

  // The top bar leaves room for the window buttons, which sit on the left
  // on macOS and on the right elsewhere.
  platform: process.platform,

  /**
   * @param {File} file
   * @returns {Promise<{ focalLength: number | null, fNumber: number | null, exposureTime: string | null, iso: number | null } | null>}
   */
  readExif: (file) =>
    ipcRenderer.invoke("exif:read", webUtils.getPathForFile(file)),

  /**
   * Writes the file next to the original one, inside a WITH_EXIF directory.
   *
   * @param {File} file
   * @param {Uint8Array} data
   * @returns {Promise<string>} path of the saved file
   */
  savePhoto: (file, data) =>
    ipcRenderer.invoke("photo:save", {
      filePath: webUtils.getPathForFile(file),
      fileName: file.name,
      data,
    }),

  /**
   * Opens the saved file in Finder, so "where did it go?" is one click away.
   *
   * @param {string} target path returned by savePhoto
   * @returns {Promise<void>}
   */
  revealPhoto: (target) => ipcRenderer.invoke("photo:reveal", target),

  /**
   * @returns {Promise<{ version: string, build: string | null, canUninstall: boolean }>}
   */
  appInfo: () => ipcRenderer.invoke("app:info"),

  /**
   * Every place the app leaves on this computer that exists right now.
   *
   * @returns {Promise<Array<{ path: string, display: string }>>}
   */
  locations: () => ipcRenderer.invoke("app:locations"),

  /**
   * @param {string} target a path returned by locations(); anything else is refused
   * @returns {Promise<boolean>}
   */
  revealLocation: (target) => ipcRenderer.invoke("app:reveal-location", target),

  /**
   * Asks for confirmation, moves the app with its data to the Trash and quits.
   *
   * @returns {Promise<boolean>} false when the dialog was cancelled
   */
  uninstall: () => ipcRenderer.invoke("app:uninstall"),
});
