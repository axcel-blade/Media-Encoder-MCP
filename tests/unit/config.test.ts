import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { loadConfig, loadDotEnv } from "../../src/config/index.js";

it("uses defaults and splits ALLOWED_PATHS", () => {
  expect(loadConfig({})).toMatchObject({ adapter: "auto", timeoutMs: 60000, logLevel: "info" });
  expect(loadConfig({ ALLOWED_PATHS: "" }).allowedPaths).toEqual([join(homedir(), process.platform === "darwin" ? "Movies" : "Videos")]);
  expect(loadConfig({ ALLOWED_PATHS: "a; b;" }).allowedPaths).toEqual([resolve("a"), resolve("b")]);
});

it("takes the path of the program, and an empty one as none", () => {
  expect(loadConfig({ MEDIA_ENCODER_PATH: " /x/AME " }).appPath).toBe("/x/AME");
  expect(loadConfig({ MEDIA_ENCODER_PATH: "" }).appPath).toBeUndefined();
});

it("rejects invalid values", () => {
  expect(() => loadConfig({ MEDIA_ENCODER_ADAPTER: "other" })).toThrow();
  expect(() => loadConfig({ MEDIA_ENCODER_TIMEOUT_MS: "1" })).toThrow();
});

it("lets the client's environment win over .env", () => {
  const dir = mkdtempSync(join(tmpdir(), "env-"));
  try {
    const file = join(dir, ".env");
    writeFileSync(file, "LOG_LEVEL=debug\nMEDIA_ENCODER_ADAPTER=mock\n");
    const env: NodeJS.ProcessEnv = { LOG_LEVEL: "error" };
    expect(loadDotEnv(env, file)).toBe(file);
    expect(env).toEqual({ LOG_LEVEL: "error", MEDIA_ENCODER_ADAPTER: "mock" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
