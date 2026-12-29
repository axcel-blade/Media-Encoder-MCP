import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { installedApps, systemPresets } from "../../src/media-encoder/app.js";

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), "apps-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const add = (...parts: string[]) => {
  const file = join(dir, ...parts);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, "");
  return file;
};

it("finds the versions on Windows, newest first", () => {
  for (const year of ["2022", "2024", "2027"]) add(`Adobe Media Encoder ${year}`, "Adobe Media Encoder.exe");
  add("Adobe Media Encoder 2026", "leftover.txt");
  add("Adobe Premiere Pro 2027", "Adobe Media Encoder.exe");
  const apps = installedApps(undefined, "win32", dir);
  expect(apps.map((a) => a.version)).toEqual(["2027", "2024"]);
  expect(systemPresets(apps[0]!, "win32")).toBe(join(dir, "Adobe Media Encoder 2027", "MediaIO", "systempresets"));
});

it("finds the versions on macOS", () => {
  const name = "Adobe Media Encoder 2027";
  const path = add(name, `${name}.app`, "Contents", "MacOS", name);
  expect(installedApps(undefined, "darwin", dir)).toEqual([{ version: "2027", path }]);
  expect(systemPresets({ version: "2027", path }, "darwin")).toBe(join(dir, name, `${name}.app`, "Contents", "MediaIO", "systempresets"));
});

it("uses only the program that is set, if there is one", () => {
  const path = add("elsewhere", "ame.exe");
  expect(installedApps(path)).toEqual([{ version: null, path }]);
  expect(installedApps(join(dir, "no.exe"))).toEqual([]);
  expect(installedApps(undefined, "win32", join(dir, "none"))).toEqual([]);
});
