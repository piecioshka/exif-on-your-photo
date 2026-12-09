# Contributing

## Requirements

- Node.js from `.nvmrc`
- macOS, Windows or Linux

## Setup

```bash
npm install
npm start
```

## Scripts

| Command                | What it does                                                       |
| ---------------------- | ------------------------------------------------------------------ |
| `npm start`            | Runs the app from source                                           |
| `npm test`             | Unit tests (Vitest)                                                |
| `npm run test:watch`   | Unit tests in watch mode                                           |
| `npm run e2e`          | End-to-end tests (Playwright driving Electron, no window shown)    |
| `npm run ci`           | Everything CI runs: formatting check, unit tests, end-to-end tests |
| `npm run build:mac`    | macOS installers into `dist/`                                      |
| `npm run build:win`    | Windows installer and portable `.exe` into `dist/`                 |
| `npm run build:linux`  | AppImage and `.deb` into `dist/`                                   |
| `npm run build`        | All three platforms at once                                        |
| `npm run install:app`  | Builds the `.app` for this Mac and puts it in `/Applications`      |
| `npm run screenshots`  | Regenerates the README screenshots                                 |
| `npm run format`       | Prettier                                                           |
| `npm run format:check` | Checks formatting without writing                                  |

Packaging uses [electron-builder](https://www.electron.build/) (`electron-builder.yml`). Every build first runs `scripts/build-info.js`, which writes the commit and its date to `build-info.json` (not tracked), so the packaged app can show its build in Settings > About. A run from source asks git instead.

`npm run install:app` builds only the unpacked app for the current architecture (no installers), quits a running copy, replaces `/Applications/EXIF on your photo.app` and opens it.

## Project structure

| Path                                      | What it does                                                                                                                                 |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `main.js`                                 | Electron main process: the window, reading EXIF with `exifr`, writing files to `WITH_EXIF`, the settings actions (Show in Finder, Uninstall) |
| `preload.js`                              | Exposes `window.photoApi` to the sandboxed renderer through `contextBridge`                                                                  |
| `renderer.js`, `index.html`, `styles.css` | The UI: the top bar, the photos view (previews, drawing the caption on a canvas) and the settings view                                       |
| `lib/photo-text.js`                       | Pure helpers shared by both processes, unit tested in `tests/`                                                                               |
| `lib/app-info.js`                         | Build info, the places the app leaves on disk and the Trash layout of Uninstall, unit tested in `tests/`                                     |
| `e2e/`                                    | End-to-end tests                                                                                                                             |
| `scripts/`                                | Build info, local install and the screenshot harness                                                                                         |

The renderer runs sandboxed without Node.js: everything that touches the disk goes through `window.photoApi`. A sandboxed preload may only `require` `electron`, `events`, `timers` and `url`, anything else breaks the whole script. `lib/photo-text.js` is loaded with a plain `<script>` tag, because ES modules over `file://` are blocked in Chromium.

## User interface

- The top bar is 40 px high, replaces the system title bar (`titleBarStyle: "hidden"`) and is the same on every view. The version sits right after the app name and always carries the `v` prefix (`v1.0.2`), here and in Settings > About.
- Settings is a view with its own route (`#settings`), not a modal. Its last three sections are Data, Uninstall and About.
- Uninstall only works in the packaged app on macOS. It asks in a native dialog, moves the app with its data to the Trash in one dated folder and quits. Elsewhere the button is disabled.
- Show in Finder accepts only the paths the app listed itself, and for photos only the files saved in the current run.
- Tab does not move between controls and nothing draws a focus ring; fields show focus with their border.

## Tests

Unit tests live in `tests/` (Vitest). End-to-end tests live in `e2e/` and drive the real app with Playwright (`_electron`).

The end-to-end tests never show a window: the helper sets `EXIF_ON_YOUR_PHOTO_HEADLESS=1`, which makes the main process create a hidden window and hide the Dock icon. `EXIF_ON_YOUR_PHOTO_USER_DATA` moves the app's data to a scratch folder under `tmp/e2e/`, and Finder is replaced with a stub.

## Screenshots

`npm run screenshots` starts the app the same hidden way and writes `docs/screenshots/*.png`. Everything in them is made up: the photos are drawn on a canvas, the EXIF values and the paths in Settings are stubbed.

## CI

GitHub Actions workflow `.github/workflows/ci.yml` runs `npm run ci` (formatting, unit tests, end-to-end tests under `xvfb-run`) on every push and pull request. The `pre-push` hook runs the same script.

`.github/workflows/release.yml` builds the installers on native runners and verifies the macOS ad-hoc signature. Started by hand from the Actions tab, it only uploads the installers as workflow artifacts:

- `macos-latest` -> `npm run build:mac`
- `windows-latest` -> `npm run build:win`
- `ubuntu-latest` -> `npm run build:linux`

## Release

```bash
npm version patch
git push --follow-tags
```

`npm version` bumps `package.json` and creates the `vX.Y.Z` tag. A pushed tag runs the release workflow: the `release` job checks that the tag matches the `package.json` version and publishes the installers from all three platforms as a GitHub release.
