const { existsSync } = require("node:fs");
const path = require("node:path");
const { expect, test } = require("@playwright/test");

const { version } = require("../package.json");
const { launch, revealedPaths, writeSamplePhoto } = require("./helpers.js");

/** @type {Awaited<ReturnType<typeof launch>>} */
let launched;

test.beforeEach(async () => {
  launched = await launch();
});

test.afterEach(async () => {
  await launched.app.close();
});

test("starts on the photos view without showing a window", async () => {
  const { app, page } = launched;

  await expect(page.locator("#drop-container")).toBeVisible();
  await expect(page.locator("#settings-view")).toBeHidden();
  const visible = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().some((window) => window.isVisible()),
  );
  expect(visible).toBe(false);
});

test("the top bar is 40 px high and shows the version on every view", async () => {
  const { page } = launched;
  const $topbar = page.locator("#topbar");

  const onPhotos = await $topbar.boundingBox();
  expect(onPhotos.y).toBe(0);
  expect(onPhotos.height).toBe(40);
  await expect(page.locator("#app-version")).toHaveText(`v${version}`);
  await expect(page.locator("#app-version")).toHaveText(/^v\d+\.\d+\.\d+/);
  await expect(page.locator("h1")).toHaveCount(1);

  // The version sits right after the app name, on the left side of the bar.
  const name = await page.locator("#topbar h1").boundingBox();
  const versionBox = await page.locator("#app-version").boundingBox();
  const gap = versionBox.x - (name.x + name.width);
  expect(gap).toBeGreaterThanOrEqual(4);
  expect(gap).toBeLessThanOrEqual(12);
  expect(versionBox.x + versionBox.width).toBeLessThan(onPhotos.width / 2);
  const nav = await page.locator("#topbar nav").boundingBox();
  expect(nav.x).toBeGreaterThan(versionBox.x + versionBox.width);

  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.locator("#settings-view")).toBeVisible();
  expect(await $topbar.boundingBox()).toEqual(onPhotos);
  await expect(page.locator("#app-version")).toHaveText(`v${version}`);
});

test("centers everything in the top bar vertically", async () => {
  const { page } = launched;

  for (const route of ["Photos", "Settings"]) {
    await page.getByRole("link", { name: route }).click();
    const offsets = await page.evaluate(() => {
      const bar = document.querySelector(".topbar").getBoundingClientRect();
      const middle = bar.top + bar.height / 2;
      return [...document.querySelectorAll(".topbar > *, .topbar__nav > *")]
        .map((element) => ({ element, box: element.getBoundingClientRect() }))
        .filter(({ box }) => box.width > 0 && box.height > 0)
        .map(({ element, box }) => ({
          name: element.id || element.className || element.tagName,
          offset: Math.abs(box.top + box.height / 2 - middle),
        }));
    });
    // The app name, the version, the navigation and both of its links.
    expect(offsets.length).toBeGreaterThanOrEqual(5);
    for (const { name, offset } of offsets) {
      expect(
        offset,
        `${name} is off the middle of the top bar on ${route}`,
      ).toBeLessThanOrEqual(1);
    }
  }
});

test("settings is a view with Data, Uninstall and About at the bottom", async () => {
  const { page } = launched;

  await page.getByRole("link", { name: "Settings" }).click();
  expect(page.url()).toMatch(/#settings$/);
  await expect(page.locator("#photos-view")).toBeHidden();
  await expect(page.locator("#settings-view h3")).toHaveText([
    "Data",
    "Uninstall",
    "About",
  ]);

  await expect(page.locator("#about-version")).toHaveText(`v${version}`);
  await expect(page.locator("#about-version")).toHaveText(/^v\d+\.\d+\.\d+/);
  await expect(page.locator("#about-build")).toHaveText(
    /^[0-9a-f]{7,} \(\d{4}-\d{2}-\d{2} \d{2}:\d{2}\)$/,
  );
});

test("uninstall is unavailable outside the installed app", async () => {
  const { page } = launched;

  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.locator("#uninstall-button")).toHaveText("Uninstall…");
  await expect(page.locator("#uninstall-button")).toBeDisabled();
  await expect(page.locator("#uninstall-hint")).toBeVisible();
  await expect(
    page.evaluate(() => window.photoApi.uninstall()),
  ).rejects.toThrow(/packaged app/);
});

test("Show in Finder works for the listed places and refuses any other path", async () => {
  const { app, page, dir } = launched;
  const dataDir = path.join(dir, "user-data");

  await page.getByRole("link", { name: "Settings" }).click();
  const $rows = page.locator("#locations-list li");
  // An isolated run lists its own data folder only, never the real install.
  await expect($rows).toHaveCount(1);
  await expect($rows.locator(".locations__path")).toHaveAttribute(
    "title",
    /user-data$/,
  );

  await $rows.getByRole("button", { name: "Show in Finder" }).click();
  await expect.poll(() => revealedPaths(app)).toEqual([dataDir]);

  for (const target of ["/", path.dirname(dataDir), `${dataDir}/../..`]) {
    await expect(
      page.evaluate((value) => window.photoApi.revealLocation(value), target),
    ).rejects.toThrow(/unknown location/);
  }
  await expect(
    page.evaluate(() => window.photoApi.revealPhoto("/etc/hosts")),
  ).rejects.toThrow(/unknown photo/);
  expect(await revealedPaths(app)).toEqual([dataDir]);
});

test("behaves like a desktop app: no Tab navigation, own select arrow", async () => {
  const { page } = launched;

  await page.locator("#quality-input").focus();
  await page.keyboard.press("Tab");
  await expect(page.locator("#quality-input")).toBeFocused();
  const outline = await page
    .locator("#quality-input")
    .evaluate((element) => getComputedStyle(element).outlineStyle);
  expect(outline).toBe("none");

  const $selects = page.locator("select");
  await expect($selects).toHaveCount(2);
  for (const $select of await $selects.all()) {
    const style = await $select.evaluate((element) => {
      const computed = getComputedStyle(element);
      return {
        appearance: computed.appearance,
        arrow: computed.backgroundImage,
        paddingRight: computed.paddingRight,
      };
    });
    expect(style.appearance).toBe("none");
    expect(style.arrow).toContain("select-arrow.svg");
    expect(style.paddingRight).toBe("28px");
  }
});

test("saving says so on the button and writes the copy to WITH_EXIF", async () => {
  const { page, dir } = launched;
  const photo = writeSamplePhoto(dir);
  const $save = page.locator("#save-button");

  await page.locator("#input-label").setInputFiles(photo);
  await expect(page.locator(".thumb")).toHaveCount(1);

  await $save.evaluate((button) => {
    window.saveButtonStates = [];
    new MutationObserver(() => {
      window.saveButtonStates.push({
        label: button.textContent.trim(),
        busy: button.getAttribute("aria-busy"),
        disabled: button.disabled,
      });
    }).observe(button, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  await $save.click();

  await expect(page.locator("#save-status")).toHaveText("Saved 1 photo");
  await expect($save).toHaveText("Save photos");
  await expect($save).toBeEnabled();
  await expect($save).not.toHaveAttribute("aria-busy");
  const states = await page.evaluate(() => window.saveButtonStates);
  expect(states).toContainEqual({
    label: "Saving photos…",
    busy: "true",
    disabled: true,
  });
  expect(
    existsSync(path.join(path.dirname(photo), "WITH_EXIF", "sample.png")),
  ).toBe(true);
});
