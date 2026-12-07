import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { mobileAppVersion, mobileBuildNumber } from "../src/mobile-app-version.js";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const versionPattern = mobileAppVersion.split(".").join("[.]");

test("la version mobile affichée correspond au projet Android", () => {
  const gradle = read("../android/app/build.gradle");
  assert.match(gradle, new RegExp(`versionName "${versionPattern}"`));
  assert.match(gradle, new RegExp(`versionCode ${mobileBuildNumber}(?![0-9])`));
});

test("la version mobile affichée correspond au projet iOS", () => {
  const project = read("../ios/App/App.xcodeproj/project.pbxproj");
  assert.match(project, new RegExp(`MARKETING_VERSION = ${versionPattern};`));
  assert.match(project, new RegExp(`CURRENT_PROJECT_VERSION = ${mobileBuildNumber};`));
});

test("l’espace parent n’écrit plus la version Android en dur", () => {
  const parentSpace = read("../src/features/ParentSpace.jsx");
  assert.doesNotMatch(parentSpace, /Version \d+[.]\d+ · application Android/);
  assert.match(parentSpace, /mobileAppVersion/);
});
